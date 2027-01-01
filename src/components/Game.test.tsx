import { render } from '@solidjs/testing-library';
import { captureArtifact, expectNoDiagnostics } from '@solidjs/diagnostics';
import { Show, createSignal, flush } from 'solid-js';
import { describe, expect, test, vi } from 'vitest';

import { NOT_RIGGED, isKey, playerTitle, titlesFor } from '../lib/easterEgg';
import { createRoomView } from '../lib/roomView';
import type { PublicPlayer, RoomView } from '../lib/types';
import Game from './Game';

const player = (id: string, over: Partial<PublicPlayer> = {}): PublicPlayer => ({
  id, name: id.toUpperCase(), score: 0, connected: true, isHost: id === 'a', isJudge: false, submitted: false, ...over,
});

const lobby: RoomView = {
  code: 'ABCDE', isPublic: false, mode: 'cards', maxAnswerLength: 80, phase: 'lobby', round: 0, target: 7, maxPlayers: 10, minPlayers: 3,
  players: [player('a'), player('b'), player('c')], blackCard: null, submissions: [],
  roundWinnerId: null, gameWinnerId: null, topCards: [], history: [], you: { id: 'a', hand: [], submitted: null },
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
  submissions: [{ id: 's1', cards: ['X', 'Y'], mine: true, voted: false }, { id: 's2', cards: ['Z', 'W'], mine: false, voted: false }],
  you: { id: 'a', hand: ['Three'], submitted: ['One', 'Two'] },
};
const reveal: RoomView = {
  ...judging, phase: 'reveal', roundWinnerId: 'c',
  players: [player('a', { submitted: true }), player('b', { isJudge: true }), player('c', { submitted: true, score: 1 })],
  submissions: [{ id: 's1', cards: ['X', 'Y'], mine: true, voted: false, playerId: 'a', winner: false, votes: 0 }, { id: 's2', cards: ['Z', 'W'], mine: false, voted: true, playerId: 'c', winner: true, votes: 2 }],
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

  test('gives other special players a title but no key icon or banner', async () => {
    expect(titlesFor(' HawkyRious ')).toEqual(titlesFor('hawk'));
    expect(isKey('KeyNihon')).toBe(true);
    expect(titlesFor('keynihon')).toEqual(titlesFor('Key'));
    expect(titlesFor('Dylan')).toEqual(titlesFor('DeSUSSYBAKA'));
    expect(titlesFor('kydros')).toContain('The creator');
    expect(playerTitle('e', 'EdinCanada')).toBe('Duck');
    expect(playerTitle('x', 'Hawks')).toBeUndefined();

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
        room.update(structuredClone({ ...lobby, players: [...lobby.players, player('h', { name: 'Hawk' })] }));
        flush();
        const row = [...container.querySelectorAll('.scoreboard li')].find((li) => li.textContent!.includes('Hawk'))!;
        expect(row.querySelector('.player-title')!.textContent).toBe(playerTitle('h', 'Hawk'));
        expect(container.querySelectorAll('.player-title')).toHaveLength(1);
        expect(container.querySelector('.key-icon')).toBeNull();
        expect(queryByText(NOT_RIGGED)).toBeNull();
      },
      { scenario: 'special-players' },
    );
    expectNoDiagnostics(artifact);
  });

  test('marks a player named Key and says the game is not rigged', async () => {
    expect(['key', 'KEY', 'Key', ' kEy '].every(isKey)).toBe(true);
    expect(['Keys', 'Key 2', 'Monkey'].some(isKey)).toBe(false);
    expect(playerTitle('p1', 'Key')).toBe(playerTitle('p1', 'key'));
    expect(titlesFor('Key')).toContain(playerTitle('p1', 'Key'));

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
        expect(row.querySelector('.player-title')!.textContent).toBe(playerTitle('k', 'KEY'));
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
  test('write mode swaps the hand for text boxes and plays what was typed', async () => {
    const sent: unknown[] = [];
    const { artifact } = await captureArtifact(
      () => {
        let room!: ReturnType<typeof createRoomView>;
        const { container, getByRole, queryByText } = render(() => {
          room = createRoomView();
          return (
            <Show when={room.view() !== null}>
              <Game view={room.view()!} selected={[]} connected onAct={(a) => sent.push(a)} onLeave={() => {}} onToggle={() => {}} onError={() => {}} />
            </Show>
          );
        });
        room.update(structuredClone({ ...playing, mode: 'write', you: { id: 'a', hand: [], submitted: null } }));
        flush();
        expect(queryByText('Your hand')).toBeNull();
        const boxes = container.querySelectorAll<HTMLTextAreaElement>('textarea.write__card');
        expect(boxes).toHaveLength(2);
        const play = getByRole('button', { name: 'Play 0/2' }) as HTMLButtonElement;
        expect(play.disabled).toBe(true);

        for (const [i, text] of ['  A duck ', 'Canada'].entries()) {
          boxes[i]!.value = text;
          boxes[i]!.dispatchEvent(new InputEvent('input', { bubbles: true }));
          flush();
        }
        expect([...container.querySelectorAll('.black_card .blank.filled')].map((b) => b.textContent)).toEqual(['A duck', 'Canada']);
        const ready = getByRole('button', { name: 'Play 2/2' }) as HTMLButtonElement;
        expect(ready.disabled).toBe(false);
        ready.click();
        expect(sent).toEqual([{ type: 'submit', cards: ['A duck', 'Canada'] }]);

        room.update(structuredClone({ ...playing, mode: 'write', round: 2, you: { id: 'a', hand: [], submitted: null } }));
        flush();
        expect([...container.querySelectorAll<HTMLTextAreaElement>('textarea.write__card')].map((b) => b.value)).toEqual(['', '']);
      },
      { scenario: 'write-mode' },
    );
    expectNoDiagnostics(artifact);
  });
  test('the host can hand over the room from the player list', async () => {
    const sent: unknown[] = [];
    const { artifact } = await captureArtifact(
      () => {
        let room!: ReturnType<typeof createRoomView>;
        const { queryAllByRole, getByRole } = render(() => {
          room = createRoomView();
          return (
            <Show when={room.view() !== null}>
              <Game view={room.view()!} selected={[]} connected onAct={(a) => sent.push(a)} onLeave={() => {}} onToggle={() => {}} onError={() => {}} />
            </Show>
          );
        });
        room.update(structuredClone(lobby));
        flush();
        expect(queryAllByRole('button', { name: /the host$/ })).toHaveLength(2);

        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
        const button = getByRole('button', { name: 'Make B the host' });
        button.click();
        expect(sent).toEqual([]);
        button.click();
        expect(sent).toEqual([{ type: 'transfer', playerId: 'b' }]);
        confirmSpy.mockRestore();

        room.update(structuredClone({ ...lobby, you: { id: 'b', hand: [], submitted: null } }));
        flush();
        expect(queryAllByRole('button', { name: /the host$/ })).toHaveLength(0);
      },
      { scenario: 'transfer-host' },
    );
    expectNoDiagnostics(artifact);
  });

  test('players upvote white cards and the end lists the most voted', async () => {
    const sent: unknown[] = [];
    const { artifact } = await captureArtifact(
      () => {
        let room!: ReturnType<typeof createRoomView>;
        const { container, getByRole, queryAllByRole, getByText } = render(() => {
          room = createRoomView();
          return (
            <Show when={room.view() !== null}>
              <Game view={room.view()!} selected={[]} connected onAct={(a) => sent.push(a)} onLeave={() => {}} onToggle={() => {}} onError={() => {}} />
            </Show>
          );
        });
        room.update(structuredClone(judging));
        flush();
        expect(queryAllByRole('button', { name: /Upvote/ })).toHaveLength(1);
        expect(getByText('Your white card')).toBeTruthy();
        getByRole('button', { name: /Upvote/ }).click();
        expect(sent).toEqual([{ type: 'vote', submissionId: 's2' }]);

        room.update(structuredClone({ ...judging, you: { id: 'b', hand: [], submitted: null } }));
        flush();
        expect(queryAllByRole('button', { name: /Upvote/ })).toHaveLength(0);

        room.update(structuredClone(reveal));
        flush();
        const vote = getByRole('button', { name: /Upvote/ });
        expect(vote.getAttribute('aria-pressed')).toBe('true');
        expect(vote.textContent).toContain('2');
        expect(getByText('0 upvotes')).toBeTruthy();

        room.update(structuredClone({
          ...judging,
          submissions: judging.submissions.map(({ mine: _mine, ...s }) => s) as RoomView['submissions'],
        }));
        flush();
        expect(queryAllByRole('button', { name: /Upvote/ })).toHaveLength(0);
        room.update(structuredClone({
          ...reveal,
          submissions: reveal.submissions.map((s) => ({ ...s, mine: false })),
        }));
        flush();
        expect(queryAllByRole('button', { name: /Upvote/ })).toHaveLength(1);

        room.update(structuredClone({
          ...reveal, phase: 'over', gameWinnerId: 'c',
          topCards: [
            { blackCard: { text: 'Best snack: ____.', pick: 1 }, cards: ['Toast'], playerName: 'C', votes: 3 },
            { blackCard: { text: 'Step 1: ____. Step 2: ____.', pick: 2 }, cards: ['Z', 'W'], playerName: 'A', votes: 1 },
          ],
        }));
        flush();
        const items = container.querySelectorAll('.top-card');
        expect(items).toHaveLength(2);
        expect(items[0]!.textContent).toContain('Best snack: Toast.');
        expect(items[0]!.textContent).toContain('C, 3 upvotes');
        expect(items[1]!.textContent).toContain('1 upvote');
        expect(container.querySelector('.history')).toBeNull();

        room.update(structuredClone({
          ...reveal, phase: 'over', gameWinnerId: 'c',
          history: [{
            round: 1, blackCard: { text: 'Best snack: ____.', pick: 1 }, judgeName: 'B',
            played: [
              { cards: ['Toast'], playerName: 'C', votes: 3, winner: true },
              { cards: ['Soup'], playerName: 'A', votes: 0, winner: false },
            ],
          }],
        }));
        flush();
        const history = container.querySelector('.history')!;
        expect(history.querySelector('summary')!.textContent).toContain('All cards played, 1 round');
        expect(history.textContent).toContain('Round 1, judged by B');
        const entries = history.querySelectorAll('.history__entry');
        expect(entries).toHaveLength(2);
        expect(entries[0]!.classList.contains('winner')).toBe(true);
        expect(entries[0]!.textContent).toContain('C, 3 upvotes');
        expect(entries[1]!.textContent).toContain('Soup');
      },
      { scenario: 'upvotes' },
    );
    expectNoDiagnostics(artifact);
  });
});
