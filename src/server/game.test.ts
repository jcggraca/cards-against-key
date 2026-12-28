import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import type { Credentials, RoomView } from '../lib/types';
import {
  DISCONNECT_GRACE_MS,
  HAND_SIZE,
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

  test('kicked players get told and lose their seat', () => {
    const room = createRoom(false);
    const { creds, view } = seat(room, ['A', 'B']);
    room.act(creds[0]!.token, { type: 'kick', playerId: creds[1]!.playerId });
    expect(view(creds[1]!).you.id).toBe('');
    expect(() => room.byToken(creds[1]!.token)).toThrow();
  });
});
