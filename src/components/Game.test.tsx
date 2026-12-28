import { render } from '@solidjs/testing-library';
import { captureArtifact, expectNoDiagnostics } from '@solidjs/diagnostics';
import { Show, createSignal, flush } from 'solid-js';
import { describe, expect, test } from 'vitest';

import { KEY_TITLES, NOT_RIGGED, isKey, keyTitle } from '../lib/easterEgg';
import { createRoomView } from '../lib/roomView';
import type { PublicPlayer, RoomView } from '../lib/types';
import Game from './Game';

const player = (id: string, over: Partial<PublicPlayer> = {}): PublicPlayer => ({
  id, name: id.toUpperCase(), score: 0, connected: true, isHost: id === 'a', isJudge: false, submitted: false, ...over,
});

const lobby: RoomView = {
  code: 'ABCDE', isPublic: false, phase: 'lobby', round: 0, target: 7, maxPlayers: 10, minPlayers: 3,
  players: [player('a'), player('b'), player('c')], blackCard: null, submissions: [],
  roundWinnerId: null, gameWinnerId: null, you: { id: 'a', hand: [], submitted: null },
};
const hand = ['One', 'Two', 'Three'];
const playing: RoomView = {
  ...lobby, phase: 'playing', round: 1,
  players: [player('a'), player('b', { isJudge: true }), player('c', { submitted: true })],
  blackCard: { text: 'Step 1: ____. Step 2: ____.', pick: 2 },
  you: { id: 'a', hand, submitted: null },
};
const judging: RoomView = {
  ...playing, phase: 'judging',
  players: [player('a', { submitted: true }), player('b', { isJudge: true }), player('c', { submitted: true })],
  submissions: [{ id: 's1', cards: ['X', 'Y'] }, { id: 's2', cards: ['Z', 'W'] }],
  you: { id: 'a', hand: ['Three'], submitted: ['One', 'Two'] },
};
const reveal: RoomView = {
  ...judging, phase: 'reveal', roundWinnerId: 'c',
  players: [player('a', { submitted: true }), player('b', { isJudge: true }), player('c', { submitted: true, score: 1 })],
  submissions: [{ id: 's1', cards: ['X', 'Y'], playerId: 'a', winner: false }, { id: 's2', cards: ['Z', 'W'], playerId: 'c', winner: true }],
};

describe('<Game />', () => {
  test('walks through a round', async () => {
    const { artifact } = await captureArtifact(
      () => {
        let room!: ReturnType<typeof createRoomView>;
        const [selected, setSelected] = createSignal<string[]>([]);
        const { container, getByText } = render(() => {
          room = createRoomView();
          return (
            <Show when={room.view() !== null}>
              <Game view={room.view()!} selected={selected()} connected onAct={() => {}} onLeave={() => {}} onToggle={() => {}} onError={() => {}} />
            </Show>
          );
        });
        const step = (v: RoomView) => {
          setSelected((sel) => sel.filter((c) => v.you.hand.includes(c)));
          room.update(structuredClone(v));
          flush();
        };
        step(lobby);
        expect(getByText('Start the game')).toBeTruthy();
        step(playing);
        expect(getByText('Play 0/2')).toBeTruthy();
        setSelected(['Two', 'One']);
        flush();
        expect(container.querySelector('.card.black_card')!.textContent).toContain('Step 1: Two. Step 2: One.');
        step({ ...playing, you: { id: 'a', hand: ['Three'], submitted: ['Two', 'One'] } });
        step(judging);
        expect(container.querySelectorAll('.submission')).toHaveLength(2);
        step(reveal);
        expect(container.textContent).toContain('C wins the round!');
        expect(container.querySelector('.submission.winner')!.textContent).toContain('C');
      },
      { scenario: 'game-round' },
    );
    expectNoDiagnostics(artifact);
  });

  test('marks a player named Key and says the game is not rigged', async () => {
    expect(['key', 'KEY', 'Key', ' kEy '].every(isKey)).toBe(true);
    expect(['Keys', 'Key 2', 'Monkey'].some(isKey)).toBe(false);
    expect(keyTitle('p1')).toBe(keyTitle('p1'));
    expect(KEY_TITLES).toContain(keyTitle('p1'));

    const { artifact } = await captureArtifact(
      () => {
        let room!: ReturnType<typeof createRoomView>;
        const { container, queryByText } = render(() => {
          room = createRoomView();
          return (
            <Show when={room.view() !== null}>
              <Game view={room.view()!} selected={[]} connected onAct={() => {}} onLeave={() => {}} onToggle={() => {}} onError={() => {}} />
            </Show>
          );
        });
        room.update(structuredClone(lobby));
        flush();
        expect(queryByText(NOT_RIGGED)).toBeNull();
        expect(container.querySelector('.key-icon')).toBeNull();

        room.update(structuredClone({ ...lobby, players: [...lobby.players, player('k', { name: 'KEY' })] }));
        flush();
        expect(queryByText(NOT_RIGGED)).toBeTruthy();
        const row = [...container.querySelectorAll('.scoreboard li')].find((li) => li.textContent!.includes('KEY'))!;
        expect(row.querySelector('.key-icon')).toBeTruthy();
        expect(row.querySelector('.player-title')!.textContent).toBe(keyTitle('k'));
        expect(container.querySelectorAll('.key-icon')).toHaveLength(1);

        room.update(structuredClone({ ...playing, players: [...playing.players, player('k', { name: 'Key' })] }));
        flush();
        expect(queryByText(NOT_RIGGED)).toBeNull();
        expect(container.querySelectorAll('.key-icon')).toHaveLength(1);
      },
      { scenario: 'key-easter-egg' },
    );
    expectNoDiagnostics(artifact);
  });
});
