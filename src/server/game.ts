import 'server-only';

import type {
  Action,
  Credentials,
  Phase,
  BlackCardData,
  PublicPlayer,
  RoomView,
} from '../lib/types';
import { WHITE_CARDS, BLACK_CARDS } from './cards';

export const HAND_SIZE = 10;
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 10;
export const DEFAULT_TARGET = 7;
export const DISCONNECT_GRACE_MS = 60_000;
export const REVEAL_MS = 10_000;

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const BLANK = '____';

export class GameError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

type Listener = (view: RoomView) => void;

interface Player {
  id: string;
  token: string;
  name: string;
  score: number;
  hand: string[];
  submission: string[] | null;
  connections: number;
  removeTimer?: ReturnType<typeof setTimeout>;
}

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function randomId(length = 10) {
  return crypto.randomUUID().replaceAll('-', '').slice(0, length);
}

function toBlackCard(text: string): BlackCardData {
  const blanks = text.split(BLANK).length - 1;
  return { text, pick: Math.max(1, blanks) };
}

export function cleanName(raw: unknown): string {
  const name = String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20);
  if (!name) throw new GameError('Pick a name first');
  return name;
}

export class Room {
  readonly players = new Map<string, Player>();
  phase: Phase = 'lobby';
  round = 0;
  target = DEFAULT_TARGET;
  hostId: string | null = null;
  judgeId: string | null = null;
  blackCard: BlackCardData | null = null;
  judgingOrder: { id: string; playerId: string; cards: string[] }[] = [];
  roundWinnerId: string | null = null;
  gameWinnerId: string | null = null;

  private whiteDeck: string[] = [];
  private whiteDiscard: string[] = [];
  private blackDeck: string[] = [];
  private listeners = new Map<string, Set<Listener>>();
  private revealTimer?: ReturnType<typeof setTimeout>;

  constructor(
    readonly code: string,
    public isPublic: boolean,
    private onEmpty: (room: Room) => void,
  ) {
    this.whiteDeck = shuffle([...new Set(WHITE_CARDS)]);
    this.blackDeck = shuffle(BLACK_CARDS);
  }

  get playerList() {
    return [...this.players.values()];
  }

  get isFull() {
    return this.players.size >= MAX_PLAYERS;
  }

  addPlayer(rawName: string): Credentials {
    if (this.isFull) throw new GameError('This room is full', 409);
    let name = cleanName(rawName);
    const taken = new Set(this.playerList.map((p) => p.name.toLowerCase()));
    for (let n = 2; taken.has(name.toLowerCase()); n++) {
      name = `${cleanName(rawName).slice(0, 17)} ${n}`;
    }
    const player: Player = {
      id: randomId(),
      token: crypto.randomUUID(),
      name,
      score: 0,
      hand: [],
      submission: null,
      connections: 0,
    };
    this.players.set(player.id, player);
    this.hostId ??= player.id;
    if (this.phase !== 'lobby' && this.phase !== 'over') this.refill(player);
    this.scheduleRemoval(player);
    this.emit();
    return { code: this.code, playerId: player.id, token: player.token };
  }

  byToken(token: string | null | undefined): Player {
    const player = token
      ? this.playerList.find((p) => p.token === token)
      : undefined;
    if (!player) throw new GameError('You are not in this room', 403);
    return player;
  }

  removePlayer(id: string) {
    const player = this.players.get(id);
    if (!player) return;
    clearTimeout(player.removeTimer);
    const order = this.playerList.map((p) => p.id);
    const wasJudge = this.judgeId === id;
    this.whiteDiscard.push(...player.hand, ...(player.submission ?? []));
    this.players.delete(id);
    this.listeners.get(id)?.forEach((send) => send(this.viewFor(id, true)));
    this.listeners.delete(id);

    if (this.players.size === 0) {
      clearTimeout(this.revealTimer);
      this.onEmpty(this);
      return;
    }
    if (this.hostId === id) this.hostId = this.playerList[0]!.id;

    const inRound = this.phase === 'playing' || this.phase === 'judging';
    if (inRound || this.phase === 'reveal') {
      if (this.players.size < MIN_PLAYERS) {
        this.backToLobby();
      } else if (wasJudge) {
        const next = order[(order.indexOf(id) + 1) % order.length]!;
        if (inRound) {
          this.returnSubmissions();
          this.startRound(this.prevOf(next));
        } else {
          this.judgeId = this.prevOf(next);
        }
      } else if (this.phase === 'judging') {
        this.judgingOrder = this.judgingOrder.filter((s) => s.playerId !== id);
        if (this.judgingOrder.length === 0) {
          this.returnSubmissions();
          this.startRound(this.judgeId);
        }
      } else if (this.phase === 'playing') {
        this.checkAllSubmitted();
      }
    }
    this.emit();
  }

  private prevOf(id: string) {
    const ids = this.playerList.map((p) => p.id);
    return ids[(ids.indexOf(id) - 1 + ids.length) % ids.length]!;
  }

  private scheduleRemoval(player: Player) {
    clearTimeout(player.removeTimer);
    player.removeTimer = setTimeout(
      () => this.removePlayer(player.id),
      DISCONNECT_GRACE_MS,
    );
  }

  subscribe(token: string | null, send: Listener): () => void {
    const player = this.byToken(token);
    clearTimeout(player.removeTimer);
    player.connections++;
    let set = this.listeners.get(player.id);
    if (!set) this.listeners.set(player.id, (set = new Set()));
    set.add(send);
    this.emit();

    let closed = false;
    return () => {
      if (closed) return;
      closed = true;
      set.delete(send);
      const current = this.players.get(player.id);
      if (!current) return;
      current.connections = Math.max(0, current.connections - 1);
      if (current.connections === 0) {
        this.scheduleRemoval(current);
        if (this.phase === 'playing') this.checkAllSubmitted();
      }
      this.emit();
    };
  }

  emit() {
    for (const [id, set] of this.listeners) {
      if (!this.players.has(id)) continue;
      const view = this.viewFor(id);
      set.forEach((send) => send(view));
    }
  }

  viewFor(id: string, kicked = false): RoomView {
    const me = this.players.get(id);
    const decided = this.phase === 'reveal' || this.phase === 'over';
    const players: PublicPlayer[] = this.playerList.map((p) => ({
      id: p.id,
      name: p.name,
      score: p.score,
      connected: p.connections > 0,
      isHost: p.id === this.hostId,
      isJudge: p.id === this.judgeId && this.phase !== 'lobby',
      submitted: p.submission !== null,
    }));
    return {
      code: this.code,
      isPublic: this.isPublic,
      phase: kicked ? 'lobby' : this.phase,
      round: this.round,
      target: this.target,
      maxPlayers: MAX_PLAYERS,
      minPlayers: MIN_PLAYERS,
      players: kicked ? [] : players,
      blackCard: this.phase === 'lobby' ? null : this.blackCard,
      submissions:
        this.phase === 'judging' || (decided && this.judgingOrder.length)
          ? this.judgingOrder.map((s) => ({
              id: s.id,
              cards: s.cards,
              ...(decided
                ? {
                    playerId: s.playerId,
                    winner: s.playerId === this.roundWinnerId,
                  }
                : {}),
            }))
          : [],
      roundWinnerId: this.roundWinnerId,
      gameWinnerId: this.gameWinnerId,
      you: {
        id: kicked ? '' : id,
        hand: me?.hand ?? [],
        submitted: me?.submission ?? null,
      },
    };
  }

  private drawWhiteCard(): string | undefined {
    if (this.whiteDeck.length === 0) {
      this.whiteDeck = shuffle(this.whiteDiscard);
      this.whiteDiscard = [];
    }
    return this.whiteDeck.pop();
  }

  private drawBlackCard(): BlackCardData {
    if (this.blackDeck.length === 0) this.blackDeck = shuffle(BLACK_CARDS);
    return toBlackCard(this.blackDeck.pop()!);
  }

  private refill(player: Player) {
    while (player.hand.length < HAND_SIZE) {
      const card = this.drawWhiteCard();
      if (card === undefined) break;
      player.hand.push(card);
    }
  }

  private returnSubmissions() {
    for (const p of this.players.values()) {
      if (p.submission) p.hand.push(...p.submission);
      p.submission = null;
    }
    this.judgingOrder = [];
  }

  private startRound(previousJudge: string | null = this.judgeId) {
    clearTimeout(this.revealTimer);
    const ids = this.playerList.map((p) => p.id);
    const prevIndex = previousJudge ? ids.indexOf(previousJudge) : -1;
    this.judgeId = ids[(prevIndex + 1) % ids.length]!;
    for (const p of this.players.values()) {
      if (p.submission) this.whiteDiscard.push(...p.submission);
      p.submission = null;
      this.refill(p);
    }
    this.round++;
    this.blackCard = this.drawBlackCard();
    this.judgingOrder = [];
    this.roundWinnerId = null;
    this.phase = 'playing';
  }

  private backToLobby() {
    clearTimeout(this.revealTimer);
    for (const p of this.players.values()) {
      this.whiteDiscard.push(...p.hand, ...(p.submission ?? []));
      p.hand = [];
      p.submission = null;
    }
    this.phase = 'lobby';
    this.judgeId = null;
    this.blackCard = null;
    this.judgingOrder = [];
    this.roundWinnerId = null;
  }

  private checkAllSubmitted() {
    if (this.phase !== 'playing') return;
    const players = this.playerList.filter((p) => p.id !== this.judgeId);
    const waiting = players.filter((p) => !p.submission && p.connections > 0);
    const submitted = players.filter((p) => p.submission);
    if (waiting.length === 0 && submitted.length > 0) {
      this.judgingOrder = shuffle(submitted).map((p) => ({
        id: randomId(8),
        playerId: p.id,
        cards: p.submission!,
      }));
      this.phase = 'judging';
    }
  }

  private newGame() {
    this.backToLobby();
    this.whiteDeck = shuffle([...new Set(WHITE_CARDS)]);
    this.whiteDiscard = [];
    this.blackDeck = shuffle(BLACK_CARDS);
    for (const p of this.players.values()) p.score = 0;
    this.round = 0;
    this.gameWinnerId = null;
    this.judgeId = null;
    const ids = this.playerList.map((p) => p.id);
    this.startRound(ids[Math.floor(Math.random() * ids.length)]!);
  }

  act(token: string | null, action: Action) {
    const me = this.byToken(token);
    const isHost = me.id === this.hostId;

    switch (action.type) {
      case 'start': {
        if (!isHost) throw new GameError('Only the host can start the game');
        if (this.phase !== 'lobby' && this.phase !== 'over')
          throw new GameError('The game is already running');
        if (this.players.size < MIN_PLAYERS)
          throw new GameError(`You need at least ${MIN_PLAYERS} players`);
        this.newGame();
        break;
      }
      case 'submit': {
        if (this.phase !== 'playing') throw new GameError('Not the time to play');
        if (me.id === this.judgeId)
          throw new GameError('The judge does not play this round');
        if (me.submission) throw new GameError('You already played');
        const cards = Array.isArray(action.cards) ? action.cards.map(String) : [];
        if (cards.length !== this.blackCard!.pick || new Set(cards).size !== cards.length)
          throw new GameError(
            `Play exactly ${this.blackCard!.pick} ${this.blackCard!.pick === 1 ? 'card' : 'cards'}`,
          );
        if (!cards.every((c) => me.hand.includes(c)))
          throw new GameError('That card is not in your hand');
        me.hand = me.hand.filter((c) => !cards.includes(c));
        me.submission = cards;
        this.checkAllSubmitted();
        break;
      }
      case 'pick': {
        if (this.phase !== 'judging') throw new GameError('Not the time to judge');
        if (me.id !== this.judgeId) throw new GameError('Only the judge picks');
        const chosen = this.judgingOrder.find((s) => s.id === action.submissionId);
        const winner = chosen && this.players.get(chosen.playerId);
        if (!winner) throw new GameError('No such white card');
        winner.score++;
        this.roundWinnerId = winner.id;
        if (winner.score >= this.target) {
          this.gameWinnerId = winner.id;
          this.phase = 'over';
        } else {
          this.phase = 'reveal';
          this.revealTimer = setTimeout(() => {
            if (this.phase !== 'reveal') return;
            this.startRound();
            this.emit();
          }, REVEAL_MS);
        }
        break;
      }
      case 'next': {
        if (this.phase !== 'reveal') throw new GameError('Nothing to skip');
        if (!isHost && me.id !== this.judgeId)
          throw new GameError('Only the judge or host can continue');
        this.startRound();
        break;
      }
      case 'settings': {
        if (!isHost) throw new GameError('Only the host can change settings');
        if (action.target !== undefined) {
          if (this.phase !== 'lobby' && this.phase !== 'over')
            throw new GameError('Change the goal between games');
          const target = Math.round(Number(action.target));
          if (!(target >= 1 && target <= 30))
            throw new GameError('Points to win must be from 1 to 30');
          this.target = target;
        }
        if (action.isPublic !== undefined) this.isPublic = Boolean(action.isPublic);
        break;
      }
      case 'kick': {
        if (!isHost) throw new GameError('Only the host can remove players');
        if (action.playerId === me.id) throw new GameError('Use leave instead');
        this.removePlayer(action.playerId);
        return;
      }
      case 'leave': {
        this.removePlayer(me.id);
        return;
      }
      default:
        throw new GameError('Unknown action');
    }
    this.emit();
  }
}

const registry = ((globalThis as { __partyRooms?: Map<string, Room> })
  .__partyRooms ??= new Map<string, Room>());

function newCode() {
  for (;;) {
    let code = '';
    for (let i = 0; i < 5; i++)
      code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    if (!registry.has(code)) return code;
  }
}

export function normalizeCode(raw: unknown) {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
}

export function createRoom(isPublic: boolean) {
  const room = new Room(newCode(), isPublic, (r) => registry.delete(r.code));
  registry.set(room.code, room);
  return room;
}

export function getRoom(code: unknown): Room {
  const room = registry.get(normalizeCode(code));
  if (!room) throw new GameError('Room not found. Check the code.', 404);
  return room;
}

export function quickMatch(name: string): Credentials {
  cleanName(name);
  const open = shuffle(
    [...registry.values()].filter((r) => r.isPublic && !r.isFull),
  ).sort((a, b) => {
    const lobby = Number(b.phase === 'lobby') - Number(a.phase === 'lobby');
    return lobby || b.players.size - a.players.size;
  });
  const room = open[0] ?? createRoom(true);
  return room.addPlayer(name);
}

export function publicRoomCount() {
  let rooms = 0;
  let players = 0;
  for (const r of registry.values()) {
    if (!r.isPublic) continue;
    rooms++;
    players += r.players.size;
  }
  return { rooms, players };
}

export function resetRooms() {
  for (const room of registry.values())
    for (const p of room.players.values()) clearTimeout(p.removeTimer);
  registry.clear();
}
