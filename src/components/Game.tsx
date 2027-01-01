import { For, Match, Show, Switch, createMemo, createSignal } from 'solid-js';

import { NOT_RIGGED, isKey, playerTitle } from '../lib/easterEgg';
import type { Action, GameMode, RoomView, SubmissionView } from '../lib/types';
import { paths } from '../router';
import { WhiteCard, BlackCard } from './Cards';
import CrownIcon from './CrownIcon';
import KeyIcon from './KeyIcon';

const MODES: { id: GameMode; label: string }[] = [
  { id: 'cards', label: 'Black and white cards' },
  { id: 'write', label: 'Write your own answers' },
];

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

export default function Game(props: {
  view: RoomView;
  selected: string[];
  connected: boolean;
  onAct: (action: Action) => void;
  onLeave: () => void;
  onToggle: (card: string) => void;
  onError: (message: string) => void;
}) {
  const isHost = createMemo(() =>
    props.view.players.some((p) => p.id === props.view.you.id && p.isHost),
  );
  const isJudge = createMemo(() =>
    props.view.players.some((p) => p.id === props.view.you.id && p.isJudge),
  );
  const judgeName = () => props.view.players.find((p) => p.isJudge)?.name;
  const judgeAway = () => props.view.players.some((p) => p.isJudge && !p.connected);
  const nameOf = (id: string | null | undefined) =>
    props.view.players.find((p) => p.id === id)?.name ?? 'Someone who left';
  const blackCard = () => props.view.blackCard!;
  const waitingOn = () =>
    props.view.players.filter((p) => !p.isJudge && !p.submitted);
  const writeMode = () => props.view.mode === 'write';
  const modeLabel = () => MODES.find((m) => m.id === props.view.mode)?.label;

  const [draft, setDraft] = createSignal<{ round: number; texts: string[] }>({
    round: 0,
    texts: [],
  });
  const answers = () =>
    Array.from({ length: blackCard().pick }, (_, i) =>
      draft().round === props.view.round ? (draft().texts[i] ?? '') : '',
    );
  const chosen = () => (writeMode() ? answers().map((a) => a.trim()) : props.selected);
  const chosenCount = () => chosen().filter(Boolean).length;
  const canWrite = () =>
    props.view.phase === 'playing' && !isJudge() && props.view.you.submitted === null;

  function writeAnswer(index: number, value: string, round: number, current: string[]) {
    const texts = [...current];
    texts[index] = value;
    setDraft({ round, texts });
  }

  const isMine = (s: SubmissionView) => s.mine || s.playerId === props.view.you.id;
  const canVote = (s: SubmissionView) =>
    !isJudge() && s.mine === false && s.playerId !== props.view.you.id;

  function handOver(playerId: string, name: string) {
    if (confirm(`Make ${name} the host? You will lose the host controls.`))
      props.onAct({ type: 'transfer', playerId });
  }

  async function copyLink() {
    const url = `${location.origin}${paths.room(props.view.code)}`;
    try {
      await navigator.clipboard.writeText(url);
      props.onError('Invite link copied');
    } catch {
      props.onError(url);
    }
  }

  return (
    <div class="game">
      <header class="room-bar">
        <div>
          Room{' '}
          <button type="button" class="code" title="Copy invite link" onClick={copyLink}>
            {props.view.code}
          </button>
          <span class="badge">{props.view.isPublic ? 'Public' : 'Private'}</span>
          <Show when={!props.connected}>
            <span class="badge warn">Reconnecting...</span>
          </Show>
        </div>
        <div class="muted">
          <Show when={props.view.phase !== 'lobby'}>
            Round {props.view.round}, first to {props.view.target}
          </Show>
        </div>
        <button type="button" class="btn btn--small" onClick={() => props.onLeave()}>
          Leave
        </button>
      </header>

      <div class="layout">
        <aside class="scoreboard">
          <h2>
            Players{' '}
            <span class="muted">
              {props.view.players.length}/{props.view.maxPlayers}
            </span>
          </h2>
          <ul>
            <For each={props.view.players} keyed={(p) => p.id}>
              {(p) => (
                <li class={{ me: p().id === props.view.you.id, away: !p().connected }}>
                  <span class="player-cell">
                    <span class="player-name">
                      {p().name}
                      <Show when={isKey(p().name)}>
                        <KeyIcon />
                      </Show>
                      <Show when={p().isHost}>
                        <span class="tag">host</span>
                      </Show>
                      <Show when={p().isJudge}>
                        <span class="tag judge">judge</span>
                      </Show>
                      <Show when={!p().connected}>
                        <span class="tag">away</span>
                      </Show>
                    </span>
                    <Show when={playerTitle(p().id, p().name)}>
                      {(title) => <span class="player-title">{title()}</span>}
                    </Show>
                  </span>
                  <span class="score-wrap">
                    <Show
                      when={
                        props.view.phase === 'playing' && !p().isJudge
                      }
                    >
                      <span class="status">{p().submitted ? 'played' : 'playing'}</span>
                    </Show>
                    <span class="score">{p().score}</span>
                    <Show when={isHost() && p().id !== props.view.you.id}>
                      <button
                        type="button"
                        class="make-host"
                        title={`Make ${p().name} the host`}
                        aria-label={`Make ${p().name} the host`}
                        onClick={() => handOver(p().id, p().name)}
                      >
                        <CrownIcon />
                      </button>
                      <button
                        type="button"
                        class="kick"
                        title={`Remove ${p().name}`}
                        aria-label={`Remove ${p().name}`}
                        onClick={() => props.onAct({ type: 'kick', playerId: p().id })}
                      >
                        ×
                      </button>
                    </Show>
                  </span>
                </li>
              )}
            </For>
          </ul>
        </aside>

        <section class="stage">
          <Switch>
            <Match when={props.view.phase === 'lobby'}>
              <div class="lobby">
                <h1>Waiting for players</h1>
                <Show when={props.view.players.some((p) => isKey(p.name))}>
                  <p class="not-rigged" role="note">
                    {NOT_RIGGED}
                  </p>
                </Show>
                <p>
                  Share the code{' '}
                  <button type="button" class="code code--big" onClick={copyLink}>
                    {props.view.code}
                  </button>{' '}
                  or{' '}
                  <button type="button" class="link" onClick={copyLink}>
                    copy the invite link
                  </button>
                  .
                </p>
                <Show
                  when={isHost()}
                  fallback={
                    <>
                      <p>Game mode: {modeLabel()}</p>
                      <p class="muted">The host will start the game.</p>
                    </>
                  }
                >
                  <div class="settings">
                    <label>
                      Game mode
                      <select
                        value={props.view.mode}
                        onChange={(e) =>
                          props.onAct({
                            type: 'settings',
                            mode: e.currentTarget.value as GameMode,
                          })
                        }
                      >
                        <For each={MODES}>
                          {(m) => <option value={m.id}>{m.label}</option>}
                        </For>
                      </select>
                    </label>
                    <label>
                      Points to win
                      <select
                        value={String(props.view.target)}
                        onChange={(e) =>
                          props.onAct({
                            type: 'settings',
                            target: Number(e.currentTarget.value),
                          })
                        }
                      >
                        <For each={[3, 5, 7, 10, 15]}>
                          {(n) => <option value={String(n)}>{n}</option>}
                        </For>
                      </select>
                    </label>
                    <label class="check">
                      <input
                        type="checkbox"
                        checked={props.view.isPublic}
                        onChange={(e) =>
                          props.onAct({
                            type: 'settings',
                            isPublic: e.currentTarget.checked,
                          })
                        }
                      />
                      Let randoms join
                    </label>
                  </div>
                  <button
                    type="button"
                    class="btn btn--primary"
                    disabled={props.view.players.length < props.view.minPlayers}
                    onClick={() => props.onAct({ type: 'start' })}
                  >
                    {props.view.players.length < props.view.minPlayers
                      ? `Need ${plural(props.view.minPlayers - props.view.players.length, 'more player')}`
                      : 'Start the game'}
                  </button>
                </Show>
              </div>
            </Match>

            <Match when={props.view.phase === 'over'}>
              <div class="over">
                <h1>{nameOf(props.view.gameWinnerId)} wins!</h1>
                <Show when={props.view.topCards.length > 0}>
                  <section class="top-cards">
                    <h2>Most voted white cards</h2>
                    <ol>
                      <For each={props.view.topCards}>
                        {(top) => (
                          <li class="top-card">
                            <BlackCard blackCard={top.blackCard} fill={top.cards} small />
                            <p class="top-card__meta">
                              <strong>{top.playerName}</strong>, {plural(top.votes, 'upvote')}
                            </p>
                          </li>
                        )}
                      </For>
                    </ol>
                  </section>
                </Show>
                <Show when={props.view.history.length > 0}>
                  <details class="history">
                    <summary>
                      All cards played, {plural(props.view.history.length, 'round')}
                    </summary>
                    <ol class="history__rounds">
                      <For each={props.view.history}>
                        {(r) => (
                          <li class="history__round">
                            <h3>
                              Round {r.round}
                              <span class="muted">, judged by {r.judgeName}</span>
                            </h3>
                            <BlackCard blackCard={r.blackCard} small />
                            <ul class="history__played">
                              <For each={r.played}>
                                {(p) => (
                                  <li class={['history__entry', { winner: p.winner }]}>
                                    <span class="history__cards">
                                      <For each={p.cards}>
                                        {(card) => <span class="card white_card">{card}</span>}
                                      </For>
                                    </span>
                                    <span class="history__meta">
                                      <strong>{p.playerName}</strong>, {plural(p.votes, 'upvote')}
                                      <Show when={p.winner}>
                                        <span class="chip">Winner</span>
                                      </Show>
                                    </span>
                                  </li>
                                )}
                              </For>
                            </ul>
                          </li>
                        )}
                      </For>
                    </ol>
                  </details>
                </Show>
                <Show
                  when={isHost()}
                  fallback={<p class="muted">Waiting for the host to start a new game.</p>}
                >
                  <button
                    type="button"
                    class="btn btn--primary"
                    onClick={() => props.onAct({ type: 'start' })}
                  >
                    Play again
                  </button>
                </Show>
              </div>
            </Match>

            <Match when={props.view.blackCard !== null}>
              <>
                <div class="table">
                  <BlackCard
                    blackCard={blackCard()}
                    fill={
                      props.view.phase === 'reveal'
                        ? props.view.submissions.find((s) => s.winner)?.cards
                        : props.view.phase === 'playing' && !isJudge()
                          ? (props.view.you.submitted ?? chosen())
                          : undefined
                    }
                  />
                  <div class="status-line">
                    <Switch>
                      <Match when={props.view.phase === 'playing'}>
                        <Show
                          when={isJudge()}
                          fallback={
                            <Show
                              when={props.view.you.submitted !== null}
                              fallback={
                                <>
                                  <span>
                                    <strong>{judgeName()}</strong> is judging.{' '}
                                    {writeMode()
                                      ? blackCard().pick > 1
                                        ? `Write ${blackCard().pick} answers, in order.`
                                        : 'Write your answer.'
                                      : `Pick ${plural(blackCard().pick, 'card')}${blackCard().pick > 1 ? ' in order' : ''}.`}
                                  </span>
                                  <button
                                    type="button"
                                    class="btn btn--primary"
                                    disabled={chosenCount() !== blackCard().pick}
                                    onClick={() =>
                                      props.onAct({ type: 'submit', cards: chosen() })
                                    }
                                  >
                                    Play {chosenCount()}/{blackCard().pick}
                                  </button>
                                </>
                              }
                            >
                              Played. Waiting on {plural(waitingOn().length, 'player')}...
                            </Show>
                          }
                        >
                          <span>
                            <strong>You are the judge.</strong> Waiting on{' '}
                            {waitingOn().map((p) => p.name).join(', ')}...
                          </span>
                        </Show>
                      </Match>
                      <Match when={props.view.phase === 'judging'}>
                        {isJudge()
                          ? 'Pick the funniest white card. Your pick counts as an upvote.'
                          : judgeAway()
                            ? `${judgeName()} is away. If they don't come back soon, the most upvoted white card wins.`
                            : `${judgeName()} is choosing the winner. Upvote the ones you like.`}
                      </Match>
                      <Match when={props.view.phase === 'reveal'}>
                        <span>
                          <strong>{nameOf(props.view.roundWinnerId)}</strong> wins
                          the round!
                        </span>
                        <Show when={isJudge() || isHost()}>
                          <button
                            type="button"
                            class="btn btn--primary"
                            onClick={() => props.onAct({ type: 'next' })}
                          >
                            Next round
                          </button>
                        </Show>
                      </Match>
                    </Switch>
                  </div>
                </div>

                <Switch>
                  <Match
                    when={
                      props.view.phase === 'judging' ||
                      props.view.phase === 'reveal'
                    }
                  >
                    <div
                      class={['submissions', { 'submissions--group': blackCard().pick > 1 }]}
                      style={{ '--pick': String(blackCard().pick) }}
                    >
                      <For each={props.view.submissions} keyed={(s) => s.id}>
                        {(s, idx) => (
                          <div class="entry">
                            <button
                              type="button"
                              class={[
                                'submission',
                                { winner: !!s().winner, pickable: isJudge() && props.view.phase === 'judging' },
                              ]}
                              disabled={!(isJudge() && props.view.phase === 'judging')}
                              onClick={() =>
                                props.onAct({ type: 'pick', submissionId: s().id })
                              }
                            >
                              <span class="submission__head">
                                <span class="submission__label">
                                  {s().playerId
                                    ? nameOf(s().playerId)
                                    : `White card ${String.fromCharCode(65 + idx())}`}
                                </span>
                                <Show when={s().winner}>
                                  <span class="chip">Winner</span>
                                </Show>
                              </span>
                              <span class="submission__cards">
                                <For each={s().cards}>
                                  {(card, i) => (
                                    <span class="card white_card">
                                      {card}
                                      <Show when={s().cards.length > 1}>
                                        <span class="order">{i() + 1}</span>
                                      </Show>
                                    </span>
                                  )}
                                </For>
                              </span>
                            </button>
                            <div class="entry__votes">
                              <Show
                                when={canVote(s())}
                                fallback={
                                  <span class="muted">
                                    {s().votes !== undefined
                                      ? plural(s().votes!, 'upvote')
                                      : isMine(s())
                                        ? 'Your white card'
                                        : ''}
                                  </span>
                                }
                              >
                                <button
                                  type="button"
                                  class={['vote', { 'vote--on': s().voted }]}
                                  aria-pressed={s().voted ? 'true' : 'false'}
                                  onClick={() =>
                                    props.onAct({ type: 'vote', submissionId: s().id })
                                  }
                                >
                                  <span aria-hidden="true">▲</span>
                                  Upvote
                                  <Show when={s().votes !== undefined}>
                                    <span class="vote__count">{s().votes}</span>
                                  </Show>
                                </button>
                              </Show>
                            </div>
                          </div>
                        )}
                      </For>
                    </div>
                  </Match>
                </Switch>

                <Show
                  when={writeMode()}
                  fallback={
                    <div
                      class={[
                        'hand-wrap',
                        {
                          'hand-wrap--resting':
                            props.view.phase !== 'playing' ||
                            isJudge() ||
                            !!props.view.you.submitted,
                        },
                      ]}
                    >
                      <h2>Your hand</h2>
                      <div class="hand">
                        <For each={props.view.you.hand}>
                          {(card) => (
                            <WhiteCard
                              text={card}
                              selected={
                                props.selected.includes(card)
                                  ? props.selected.indexOf(card)
                                  : undefined
                              }
                              disabled={
                                props.view.phase !== 'playing' ||
                                isJudge() ||
                                !!props.view.you.submitted
                              }
                              onClick={() => props.onToggle(card)}
                            />
                          )}
                        </For>
                      </div>
                    </div>
                  }
                >
                  <Show when={canWrite()}>
                    <div class="write-wrap">
                      <h2>{blackCard().pick > 1 ? 'Your answers' : 'Your answer'}</h2>
                      <div class="write">
                        <For each={answers()} keyed={false}>
                          {(text, i) => (
                            <label class="write__field">
                              <span class="write__label">
                                {blackCard().pick > 1 ? `White card ${i + 1}` : 'Your white card'}
                              </span>
                              <textarea
                                class="card white_card write__card"
                                rows={3}
                                maxlength={props.view.maxAnswerLength}
                                value={text()}
                                onInput={(e) =>
                                  writeAnswer(
                                    i,
                                    e.currentTarget.value,
                                    props.view.round,
                                    answers(),
                                  )
                                }
                              />
                            </label>
                          )}
                        </For>
                      </div>
                    </div>
                  </Show>
                </Show>
              </>
            </Match>
          </Switch>
        </section>
      </div>
    </div>
  );
}
