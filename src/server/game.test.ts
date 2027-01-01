import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import type { Credentials, RoomView } from '../lib/types';
import {
  DISCONNECT_GRACE_MS,
  HAND_SIZE,
  JUDGE_AWAY_MS,
  MAX_ANSWER_LENGTH,
  REVEAL_MS,
  createRoom,
  getRoom,
  quickMatch,
  resetRooms,
  type Room,
} from './game';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  resetRooms();
  vi.useRealTimers();
});

function seat(room: Room, names: string[]) {
  const views = new Map<string, RoomView>();
  const creds = names.map((n) => {
    const c = room.addPlayer(n);
    room.subscribe(c.token, (v) => views.set(c.playerId, v));
    return c;
  });
  return { creds, view: (c: Credentials) => views.get(c.playerId)! };
}

function playRound(room: Room, creds: Credentials[], view: (c: Credentials) => RoomView) {
  const judge = creds.find((c) => c.playerId === room.judgeId)!;
  for (const c of creds) {
    if (c === judge) continue;
    const v = view(c);
    room.act(c.token, { type: 'submit', cards: v.you.hand.slice(0, v.blackCard!.pick) });
  }
  expect(room.phase).toBe('judging');
  return judge;
}

describe('rooms', () => {
  test('codes are 5 letters and lookups ignore case', () => {
    const room = createRoom(false);
    expect(room.code).toMatch(/^[A-Z]{5}$/);
    expect(getRoom(room.code.toLowerCase())).toBe(room);
    expect(() => getRoom('ZZZZZ')).toThrow(/not found/);
  });

  test('duplicate names get a number', () => {
    const room = createRoom(false);
    room.addPlayer('Sam');
    room.addPlayer('sam');
    expect(room.playerList.map((p) => p.name)).toEqual(['Sam', 'sam 2']);
  });

  test('quick match joins public rooms only, else opens one', () => {
    const priv = createRoom(false);
    priv.addPlayer('A');
    const first = quickMatch('B');
    expect(first.code).not.toBe(priv.code);
    expect(getRoom(first.code).isPublic).toBe(true);
    const second = quickMatch('C');
    expect(second.code).toBe(first.code);
  });

  test('players who never connect are removed, and the empty room deleted', () => {
    const room = createRoom(true);
    room.addPlayer('Ghost');
    vi.advanceTimersByTime(DISCONNECT_GRACE_MS + 1);
    expect(() => getRoom(room.code)).toThrow();
  });
});

describe('a game', () => {
  test('needs three players and the host to start', () => {
    const room = createRoom(false);
    const { creds } = seat(room, ['A', 'B']);
    expect(() => room.act(creds[0]!.token, { type: 'start' })).toThrow(/at least 3/);
    const { creds: more } = seat(room, ['C']);
    expect(() => room.act(more[0]!.token, { type: 'start' })).toThrow(/host/);
    room.act(creds[0]!.token, { type: 'start' });
    expect(room.phase).toBe('playing');
    for (const p of room.playerList) expect(p.hand).toHaveLength(HAND_SIZE);
  });

  test('hides other hands and anonymizes white cards until judged', () => {
    const room = createRoom(false);
    const { creds, view } = seat(room, ['A', 'B', 'C']);
    room.act(creds[0]!.token, { type: 'start' });
    const judge = playRound(room, creds, view);
    const v = view(judge);
    expect(v.submissions).toHaveLength(2);
    expect(v.submissions.every((s) => s.playerId === undefined)).toBe(true);
    expect(JSON.stringify(v)).not.toContain(
      room.playerList.find((p) => p.id !== judge.playerId)!.hand[0],
    );
  });

  test('a full round: judge picks, scores, rotates, refills', () => {
    const room = createRoom(false);
    const { creds, view } = seat(room, ['A', 'B', 'C']);
    room.act(creds[0]!.token, { type: 'start' });
    const judge = playRound(room, creds, view);
    expect(() =>
      room.act(creds.find((c) => c !== judge)!.token, {
        type: 'pick',
        submissionId: view(judge).submissions[0]!.id,
      }),
    ).toThrow(/judge/);
    const chosen = view(judge).submissions[0]!;
    room.act(judge.token, { type: 'pick', submissionId: chosen.id });
    expect(room.phase).toBe('reveal');
    const winnerId = view(judge).submissions.find((s) => s.winner)!.playerId!;
    expect(room.players.get(winnerId)!.score).toBe(1);

    vi.advanceTimersByTime(REVEAL_MS + 1);
    expect(room.phase).toBe('playing');
    expect(room.round).toBe(2);
    expect(room.judgeId).not.toBe(judge.playerId);
    for (const p of room.playerList) expect(p.hand).toHaveLength(HAND_SIZE);
  });

  test('rejects cards not in hand and wrong counts', () => {
    const room = createRoom(false);
    const { creds, view } = seat(room, ['A', 'B', 'C']);
    room.act(creds[0]!.token, { type: 'start' });
    const player = creds.find((c) => c.playerId !== room.judgeId)!;
    expect(() =>
      room.act(player.token, { type: 'submit', cards: ['Not a real card'.repeat(room.blackCard!.pick)] }),
    ).toThrow();
    expect(() =>
      room.act(player.token, { type: 'submit', cards: view(player).you.hand.slice(0, room.blackCard!.pick + 1) }),
    ).toThrow(/exactly/);
  });

  test('reaching the target ends the game; play again resets scores', () => {
    const room = createRoom(false);
    const { creds, view } = seat(room, ['A', 'B', 'C']);
    room.act(creds[0]!.token, { type: 'settings', target: 1 });
    room.act(creds[0]!.token, { type: 'start' });
    const judge = playRound(room, creds, view);
    room.act(judge.token, { type: 'pick', submissionId: view(judge).submissions[0]!.id });
    expect(room.phase).toBe('over');
    expect(room.gameWinnerId).toBeTruthy();
    room.act(creds[0]!.token, { type: 'start' });
    expect(room.phase).toBe('playing');
    expect(room.playerList.every((p) => p.score === 0)).toBe(true);
  });

  test('a disconnected player does not block the round', () => {
    const room = createRoom(false);
    const views = new Map<string, RoomView>();
    const creds = ['A', 'B', 'C', 'D'].map((n) => room.addPlayer(n));
    const unsubs = creds.map((c) =>
      room.subscribe(c.token, (v) => views.set(c.playerId, v)),
    );
    room.act(creds[0]!.token, { type: 'start' });
    const others = creds.filter((c) => c.playerId !== room.judgeId);
    unsubs[creds.indexOf(others[0]!)]!();
    for (const c of others.slice(1)) {
      const v = views.get(c.playerId)!;
      room.act(c.token, { type: 'submit', cards: v.you.hand.slice(0, v.blackCard!.pick) });
    }
    expect(room.phase).toBe('judging');
    expect(room.judgingOrder).toHaveLength(2);
  });

  test('the judge leaving restarts the round with cards returned', () => {
    const room = createRoom(false);
    const { creds, view } = seat(room, ['A', 'B', 'C', 'D']);
    room.act(creds[0]!.token, { type: 'start' });
    const judge = creds.find((c) => c.playerId === room.judgeId)!;
    const player = creds.find((c) => c !== judge)!;
    const hand = view(player).you.hand;
    room.act(player.token, { type: 'submit', cards: hand.slice(0, room.blackCard!.pick) });
    room.act(judge.token, { type: 'leave' });
    expect(room.phase).toBe('playing');
    expect(room.players.has(judge.playerId)).toBe(false);
    expect(room.judgeId).not.toBe(judge.playerId);
    expect([...view(player).you.hand].sort()).toEqual([...hand].sort());
  });

  test('the judge leaving during the reveal passes judging to the next seat', () => {
    const room = createRoom(false);
    const { creds, view } = seat(room, ['A', 'B', 'C', 'D']);
    room.act(creds[0]!.token, { type: 'start' });
    const judge = playRound(room, creds, view);
    room.act(judge.token, { type: 'pick', submissionId: view(judge).submissions[0]!.id });
    expect(room.phase).toBe('reveal');
    const order = room.playerList.map((p) => p.id);
    const expected = order[(order.indexOf(judge.playerId) + 1) % order.length];
    room.act(judge.token, { type: 'leave' });
    expect(room.judgeId).toBeNull();
    expect(view(creds.find((c) => c !== judge)!).players.some((p) => p.isJudge)).toBe(false);
    vi.advanceTimersByTime(REVEAL_MS + 1);
    expect(room.phase).toBe('playing');
    expect(room.judgeId).toBe(expected);
  });

  test('dropping below three players goes back to the lobby; host passes on', () => {
    const room = createRoom(false);
    const { creds } = seat(room, ['A', 'B', 'C']);
    room.act(creds[0]!.token, { type: 'start' });
    room.act(creds[0]!.token, { type: 'leave' });
    expect(room.phase).toBe('lobby');
    expect(room.hostId).toBe(creds[1]!.playerId);
  });

  test('the host can hand the room to another player', () => {
    const room = createRoom(false);
    const { creds, view } = seat(room, ['Ana', 'Bo', 'Cy']);
    const [ana, bo, cy] = creds as [Credentials, Credentials, Credentials];
    expect(() => room.act(bo.token, { type: 'transfer', playerId: cy.playerId })).toThrow(/host/);
    expect(() => room.act(ana.token, { type: 'transfer', playerId: ana.playerId })).toThrow(/already/);
    expect(() => room.act(ana.token, { type: 'transfer', playerId: 'nobody' })).toThrow(/not in this room/);

    room.act(ana.token, { type: 'transfer', playerId: bo.playerId });
    expect(room.hostId).toBe(bo.playerId);
    expect(view(cy).players.find((p) => p.isHost)!.id).toBe(bo.playerId);
    expect(() => room.act(ana.token, { type: 'start' })).toThrow(/host/);
    room.act(bo.token, { type: 'start' });
    expect(room.phase).toBe('playing');
    room.act(bo.token, { type: 'transfer', playerId: ana.playerId });
    expect(room.hostId).toBe(ana.playerId);
  });

  test('kicked players get told and lose their seat', () => {
    const room = createRoom(false);
    const { creds, view } = seat(room, ['A', 'B']);
    room.act(creds[0]!.token, { type: 'kick', playerId: creds[1]!.playerId });
    expect(view(creds[1]!).you.id).toBe('');
    expect(() => room.byToken(creds[1]!.token)).toThrow();
  });
});

describe('upvotes', () => {
  function setup() {
    const room = createRoom(false);
    const { creds, view } = seat(room, ['A', 'B', 'C', 'D']);
    room.act(creds[0]!.token, { type: 'start' });
    const judge = playRound(room, creds, view);
    const players = creds.filter((c) => c !== judge);
    return { room, creds, view, judge, players };
  }
  const entryOf = (room: Room, playerId: string) =>
    room.judgingOrder.find((s) => s.playerId === playerId)!.id;

  test('players upvote others, toggle, and the judge only votes by picking', () => {
    const { room, view, judge, players } = setup();
    const [p1, p2, p3] = players as [Credentials, Credentials, Credentials];
    const own = entryOf(room, p1.playerId);
    const other = entryOf(room, p2.playerId);

    expect(() => room.act(p1.token, { type: 'vote', submissionId: own })).toThrow(/own/);
    expect(() => room.act(judge.token, { type: 'vote', submissionId: other })).toThrow(/judge/);

    room.act(p1.token, { type: 'vote', submissionId: other });
    const mine = view(p1).submissions;
    expect(mine.find((s) => s.id === own)).toMatchObject({ mine: true, voted: false });
    expect(mine.find((s) => s.id === other)).toMatchObject({ mine: false, voted: true });
    expect(mine.every((s) => s.votes === undefined)).toBe(true);

    room.act(p1.token, { type: 'vote', submissionId: other });
    expect(view(p1).submissions.find((s) => s.id === other)!.voted).toBe(false);
    room.act(p1.token, { type: 'vote', submissionId: other });
    room.act(p3.token, { type: 'vote', submissionId: other });

    room.act(judge.token, { type: 'pick', submissionId: other });
    expect(view(p1).submissions.find((s) => s.id === other)!.votes).toBe(3);
    room.act(p3.token, { type: 'vote', submissionId: own });
    expect(view(p1).submissions.find((s) => s.id === own)!.votes).toBe(1);
  });

  test('the end of the game lists the most voted white cards', () => {
    const { room, creds, view, judge, players } = setup();
    room.target = 2;
    const [p1, p2, p3] = players as [Credentials, Credentials, Credentials];
    const loved = entryOf(room, p2.playerId);
    room.act(p1.token, { type: 'vote', submissionId: loved });
    room.act(p3.token, { type: 'vote', submissionId: loved });
    room.act(judge.token, { type: 'pick', submissionId: entryOf(room, p1.playerId) });
    expect(view(p1).topCards).toEqual([]);
    const lovedCards = room.judgingOrder.find((s) => s.id === loved)!.cards;

    let lastJudge = judge;
    while (room.phase !== 'over') {
      room.act(lastJudge.token, { type: 'next' });
      lastJudge = playRound(room, creds, view);
      room.act(lastJudge.token, { type: 'pick', submissionId: room.judgingOrder[0]!.id });
    }
    const top = view(p1).topCards;
    expect(top[0]).toMatchObject({
      playerName: room.players.get(p2.playerId)!.name,
      votes: 2,
      cards: lovedCards,
    });
    expect(top.length).toBeLessThanOrEqual(3);
    expect(top.every((t, i) => i === 0 || t.votes <= top[i - 1]!.votes)).toBe(true);

    const history = view(p1).history;
    expect(history.map((r) => r.round)).toEqual(history.map((_, i) => i + 1));
    expect(history[0]!.judgeName).toBe(room.players.get(judge.playerId)!.name);
    for (const r of history) {
      expect(r.played).toHaveLength(3);
      expect(r.played.filter((p) => p.winner)).toHaveLength(1);
      expect(r.played[0]!.winner).toBe(true);
    }
    expect(history[0]!.played.find((p) => p.votes === 2)).toMatchObject({
      playerName: room.players.get(p2.playerId)!.name,
      cards: lovedCards,
      winner: false,
    });

    room.act(creds[0]!.token, { type: 'start' });
    expect(room.pastEntries).toEqual([]);
  });
});

describe('an away judge', () => {
  function judging() {
    const room = createRoom(false);
    const views = new Map<string, RoomView>();
    const unsubs = new Map<string, () => void>();
    const creds = ['A', 'B', 'C', 'D'].map((n) => {
      const c = room.addPlayer(n);
      unsubs.set(c.playerId, room.subscribe(c.token, (v) => views.set(c.playerId, v)));
      return c;
    });
    const view = (c: Credentials) => views.get(c.playerId)!;
    room.act(creds[0]!.token, { type: 'start' });
    const judge = playRound(room, creds, view);
    return { room, creds, judge, drop: () => unsubs.get(judge.playerId)!() };
  }

  test('the most upvoted white card wins when the judge stays away', () => {
    const { room, creds, judge, drop } = judging();
    const [p1, p2] = creds.filter((c) => c !== judge) as [Credentials, Credentials];
    const loved = room.judgingOrder.find((s) => s.playerId === p2.playerId)!;
    room.act(p1.token, { type: 'vote', submissionId: loved.id });
    drop();
    vi.advanceTimersByTime(JUDGE_AWAY_MS - 1);
    expect(room.phase).toBe('judging');
    vi.advanceTimersByTime(1);
    expect(room.phase).toBe('reveal');
    expect(room.roundWinnerId).toBe(p2.playerId);
    expect(loved.voters.has(judge.playerId)).toBe(false);
    expect(room.players.has(judge.playerId)).toBe(true);
  });

  test('a judge who comes back in time still picks', () => {
    const { room, judge, drop } = judging();
    drop();
    vi.advanceTimersByTime(JUDGE_AWAY_MS / 2);
    room.subscribe(judge.token, () => {});
    vi.advanceTimersByTime(JUDGE_AWAY_MS);
    expect(room.phase).toBe('judging');
    room.act(judge.token, { type: 'pick', submissionId: room.judgingOrder[0]!.id });
    expect(room.phase).toBe('reveal');
  });
});

describe('write mode', () => {
  test('only the host sets it, and only between games', () => {
    const room = createRoom(false);
    const { creds } = seat(room, ['Ana', 'Bo', 'Cy']);
    expect(room.mode).toBe('cards');
    expect(() => room.act(creds[1]!.token, { type: 'settings', mode: 'write' })).toThrow(/host/);
    expect(() => room.act(creds[0]!.token, { type: 'settings', mode: 'nope' as 'write' })).toThrow(/mode/);
    room.act(creds[0]!.token, { type: 'settings', mode: 'write' });
    expect(room.mode).toBe('write');
    room.act(creds[0]!.token, { type: 'start' });
    expect(() => room.act(creds[0]!.token, { type: 'settings', mode: 'cards' })).toThrow(/between games/);
  });

  test('deals no cards and plays the typed answers', () => {
    const room = createRoom(false);
    const { creds, view } = seat(room, ['Ana', 'Bo', 'Cy']);
    room.act(creds[0]!.token, { type: 'settings', mode: 'write' });
    room.act(creds[0]!.token, { type: 'start' });
    expect(creds.every((c) => view(c).you.hand.length === 0)).toBe(true);
    expect(view(creds[0]!).mode).toBe('write');

    const judge = creds.find((c) => c.playerId === room.judgeId)!;
    const players = creds.filter((c) => c !== judge);
    const pick = room.blackCard!.pick;
    const answer = (text: string) => Array.from({ length: pick }, (_, i) => `${text} ${i}`);

    expect(() => room.act(players[0]!.token, { type: 'submit', cards: answer('x').slice(1) })).toThrow(/Write/);
    expect(() => room.act(players[0]!.token, { type: 'submit', cards: answer('x').map(() => '   ') })).toThrow(/Write/);

    const long = 'a'.repeat(MAX_ANSWER_LENGTH + 20);
    room.act(players[0]!.token, { type: 'submit', cards: answer(`  A   duck ${long}`) });
    room.act(players[1]!.token, { type: 'submit', cards: answer('Canada') });
    expect(room.phase).toBe('judging');
    const texts = view(judge).submissions.flatMap((s) => s.cards);
    expect(texts).toContain('Canada 0');
    expect(texts.every((t) => t.length <= MAX_ANSWER_LENGTH && !t.includes('  '))).toBe(true);

    room.act(judge.token, { type: 'pick', submissionId: view(judge).submissions[0]!.id });
    room.act(judge.token, { type: 'next' });
    expect(room.phase).toBe('playing');
    expect(creds.every((c) => view(c).you.hand.length === 0)).toBe(true);
  });
});
