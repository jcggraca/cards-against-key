import { Title } from '@solidjs/meta';
import { useNavigate } from '@solidjs/router';
import { For, Match, Switch, createSignal, onSettled } from 'solid-js';
import { env } from 'virtual:solid-env/client';

import { BlackCard } from '../components/Cards';
import {
  api,
  normalizeCode,
  rememberName,
  saveCredentials,
  savedName,
} from '../lib/client';
import type { Credentials } from '../lib/types';
import { paths } from '../router';

type Way = 'quick' | 'create' | 'join';

const WAYS: { id: Way; label: string; short: string }[] = [
  { id: 'quick', label: 'Play with randoms', short: 'Random room' },
  { id: 'create', label: 'Create a room', short: 'New room' },
  { id: 'join', label: 'Join with a code', short: 'Join a room' },
];

const SAMPLES = [
  { blackCard: 'The secret to a long and happy life is ____.', whiteCard: 'Naming my houseplants' },
  { blackCard: 'All I want for my birthday is ____.', whiteCard: 'The Wi-Fi password' },
  { blackCard: 'Doctors hate this one weird trick: ____!', whiteCard: 'My fourth coffee of the day' },
];

export default function Home() {
  const navigate = useNavigate();
  const [name, setName] = createSignal('');
  const [code, setCode] = createSignal('');
  const [isPublic, setIsPublic] = createSignal(false);
  const [way, setWay] = createSignal<Way>('quick');
  const [busy, setBusy] = createSignal<Way | null>(null);
  const [error, setError] = createSignal('');
  const [sample, setSample] = createSignal(0);

  onSettled(() => {
    setName(savedName());
    setSample(Math.floor(Math.random() * SAMPLES.length));
  });

  function choose(next: Way, focus = false) {
    setWay(next);
    setError('');
    if (focus) document.getElementById(`way-${next}`)?.focus();
  }

  function onTabKey(e: KeyboardEvent) {
    const i = WAYS.findIndex((w) => w.id === way());
    const last = WAYS.length - 1;
    const to =
      e.key === 'ArrowRight' ? (i === last ? 0 : i + 1)
      : e.key === 'ArrowLeft' ? (i === 0 ? last : i - 1)
      : e.key === 'Home' ? 0
      : e.key === 'End' ? last
      : -1;
    if (to < 0) return;
    e.preventDefault();
    choose(WAYS[to]!.id, true);
  }

  async function go(kind: Way, request: () => Promise<Credentials>) {
    setError('');
    setBusy(kind);
    try {
      rememberName(name());
      const creds = await request();
      saveCredentials(creds);
      navigate(paths.room(creds.code));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(null);
    }
  }

  function submit(e: SubmitEvent) {
    e.preventDefault();
    const kind = way();
    const player = name();
    const room = code();
    const open = isPublic();
    if (!player.trim()) {
      setError('Pick a name first');
      document.getElementById('player-name')?.focus();
      return;
    }
    if (kind === 'quick') return void go('quick', () => api.quick(player));
    if (kind === 'create') return void go('create', () => api.create(player, open));
    if (room.length < 5) {
      setError('Room codes have 5 letters');
      document.getElementById('room-code')?.focus();
      return;
    }
    void go('join', () => api.join(room, player));
  }

  return (
    <main id="main" class="home">
      <Title>{env.VITE_APP_NAME}</Title>

      <section class="marquee">
        <div class="container">
          <h1 class="marquee__head">{env.VITE_APP_NAME}</h1>
          <div class="marquee__foot">
            <div class="marquee__play">
              <p class="lead">A fill-in-the-blank card game to play online with friends.</p>
              <form class="ways" onSubmit={submit}>
                <label for="player-name" class="ways__label">
                  Your name
                </label>
                <input
                  id="player-name"
                  name="nickname"
                  maxlength="20"
                  autocomplete="nickname"
                  value={name()}
                  onInput={(e) => setName(e.currentTarget.value)}
                />
                <div class="tabs" role="tablist" aria-label="How to play">
                  <For each={WAYS}>
                    {(w) => (
                      <button
                        type="button"
                        role="tab"
                        id={`way-${w.id}`}
                        class="tab"
                        aria-selected={way() === w.id ? 'true' : 'false'}
                        aria-controls="way-panel"
                        tabindex={way() === w.id ? 0 : -1}
                        onClick={() => choose(w.id)}
                        onKeyDown={onTabKey}
                      >
                        <span class="tab__long">{w.label}</span>
                        <span class="tab__short">{w.short}</span>
                      </button>
                    )}
                  </For>
                </div>
                <div
                  id="way-panel"
                  class="tab-panel"
                  role="tabpanel"
                  aria-labelledby={`way-${way()}`}
                >
                  <Switch>
                    <Match when={way() === 'quick'}>
                      <p class="tab-panel__note">Jump into a random public room with strangers.</p>
                      <button type="submit" class="btn btn--primary" disabled={busy() !== null}>
                        {busy() === 'quick' ? 'Finding a room...' : 'Find a room'}
                      </button>
                    </Match>
                    <Match when={way() === 'create'}>
                      <p class="tab-panel__note">Get a code and share it with your friends.</p>
                      <label class="check">
                        <input
                          type="checkbox"
                          checked={isPublic()}
                          onChange={(e) => setIsPublic(e.currentTarget.checked)}
                        />
                        Let randoms join too
                      </label>
                      <button type="submit" class="btn btn--primary" disabled={busy() !== null}>
                        {busy() === 'create' ? 'Creating...' : 'Create room'}
                      </button>
                    </Match>
                    <Match when={way() === 'join'}>
                      <label for="room-code" class="tab-panel__note">
                        The 5-letter code from your friend.
                      </label>
                      <div class="ways__row">
                        <input
                          id="room-code"
                          name="code"
                          class="code-input"
                          placeholder="ABCDE"
                          maxlength="5"
                          autocomplete="off"
                          autocapitalize="characters"
                          value={code()}
                          onInput={(e) => {
                            const next = normalizeCode(e.currentTarget.value);
                            e.currentTarget.value = next;
                            setCode(next);
                          }}
                        />
                        <button type="submit" class="btn btn--primary" disabled={busy() !== null}>
                          {busy() === 'join' ? 'Joining...' : 'Join'}
                        </button>
                      </div>
                    </Match>
                  </Switch>
                  <p class="form-error" role="alert">
                    {error()}
                  </p>
                </div>
              </form>
            </div>
            <figure class="specimen" aria-label="A sample round">
              <For each={[sample()]}>
                {(i) => (
                  <div class="specimen__deal">
                    <BlackCard
                      blackCard={{ text: SAMPLES[i]!.blackCard, pick: 1 }}
                      fill={[SAMPLES[i]!.whiteCard]}
                    />
                    <div class="card white_card specimen__white-card" aria-hidden="true">
                      {SAMPLES[i]!.whiteCard}
                    </div>
                  </div>
                )}
              </For>
            </figure>
          </div>
        </div>
      </section>

      <section class="bill" aria-label="How a game runs">
        <div class="container">
          <div class="bill__grid">
            <span class="bill__field bill__field--1" aria-hidden="true" />
            <span class="bill__field bill__field--2" aria-hidden="true" />
            <p class="bill__fig bill__fig--1">Everyone plays a white card.</p>
            <p class="bill__fig bill__fig--2">The judge picks the funniest.</p>
            <p class="bill__fig bill__fig--3">First to the target score wins.</p>
          </div>
        </div>
      </section>
    </main>
  );
}
