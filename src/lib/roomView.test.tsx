import { render } from '@solidjs/testing-library';
import { captureArtifact, expectNoDiagnostics } from '@solidjs/diagnostics';
import { For, Show, flush } from 'solid-js';
import { describe, expect, test } from 'vitest';

import { createRoomView } from './roomView';
import type { RoomView } from './types';

const base = (over: Partial<RoomView> = {}): RoomView => ({
  code: 'ABCDE',
  isPublic: false,
  mode: 'cards',
  maxAnswerLength: 80,
  topCards: [],
  history: [],
  phase: 'lobby',
  round: 0,
  target: 7,
  maxPlayers: 10,
  minPlayers: 3,
  players: [
    { id: 'a', name: 'Ana', score: 0, connected: true, isHost: true, isJudge: false, submitted: false },
  ],
  blackCard: null,
  submissions: [],
  roundWinnerId: null,
  gameWinnerId: null,
  you: { id: 'a', hand: [], submitted: null },
  ...over,
});

describe('createRoomView', () => {
  test('server updates render with no diagnostics', async () => {
    const { artifact } = await captureArtifact(
      () => {
        let state!: ReturnType<typeof createRoomView>;
        const { container } = render(() => {
          state = createRoomView();
          return (
            <Show when={state.view() !== null}>
              <ul>
                <For each={state.view()!.players} keyed={(p) => p.id}>
                  {(p) => <li>{p().name}:{p().score}</li>}
                </For>
                <li>{state.view()!.you.hand.length} cards</li>
              </ul>
            </Show>
          );
        });
        state.update(base());
        flush();
        expect(container.textContent).toBe('Ana:00 cards');
        state.update(
          base({
            players: [
              { ...base().players[0]!, score: 2 },
              { id: 'b', name: 'Bo', score: 1, connected: true, isHost: false, isJudge: true, submitted: false },
            ],
            you: { id: 'a', hand: ['x', 'y'], submitted: null },
          }),
        );
        flush();
        expect(container.textContent).toBe('Ana:2Bo:12 cards');
      },
      { scenario: 'room-view-updates' },
    );
    expectNoDiagnostics(artifact);
  });
});
