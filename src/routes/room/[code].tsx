import { Title } from '@solidjs/meta';
import { useNavigate, type RouteProps } from '@solidjs/router';
import {
  Show,
  createSignal,
  onSettled,
} from 'solid-js';
import { env } from 'virtual:solid-env/client';

import Game from '../../components/Game';
import {
  api,
  forgetCredentials,
  loadCredentials,
  normalizeCode,
  rememberName,
  saveCredentials,
  savedName,
} from '../../lib/client';
import { createRoomView } from '../../lib/roomView';
import type { Action, Credentials, RoomView } from '../../lib/types';
import { paths } from '../../router';

export default function RoomPage(props: RouteProps<'/room/:code'>) {
  const navigate = useNavigate();
  const code = () => normalizeCode(props.params.code ?? '');

  const [creds, setCreds] = createSignal<Credentials | null>(null);
  const room = createRoomView();
  const [ready, setReady] = createSignal(false);
  const [fatal, setFatal] = createSignal('');
  const [error, setError] = createSignal('');
  const [connected, setConnected] = createSignal(true);
  const [selected, setSelected] = createSignal<string[]>([]);
  const [name, setName] = createSignal('');
  const [joining, setJoining] = createSignal(false);

  let source: EventSource | undefined;
  let errorTimer: ReturnType<typeof setTimeout> | undefined;

  function showError(message: string) {
    setError(message);
    clearTimeout(errorTimer);
    errorTimer = setTimeout(() => setError(''), 4000);
  }

  function connect(c: Credentials) {
    source?.close();
    const es = new EventSource(
      `/api/rooms/${encodeURIComponent(c.code)}/events?token=${encodeURIComponent(c.token)}`,
    );
    source = es;
    es.addEventListener('open', () => setConnected(true));
    es.addEventListener('error', () => {
      if (source === es) setConnected(false);
    });
    es.addEventListener('state', (e) => {
      const next = JSON.parse((e as MessageEvent).data) as RoomView;
      const newRound = next.round !== room.view()?.round;
      setSelected((s) => (newRound ? [] : s.filter((card) => next.you.hand.includes(card))));
      room.update(next);
      setConnected(true);
    });
    es.addEventListener('fatal', (e) => {
      es.close();
      forgetCredentials(c.code);
      setCreds(null);
      room.clear();
      setFatal(JSON.parse((e as MessageEvent).data).message);
    });
  }

  onSettled(() => {
    const saved = loadCredentials(code());
    setName(savedName());
    setCreds(saved);
    setReady(true);
    if (saved) connect(saved);
    return () => {
      source?.close();
      clearTimeout(errorTimer);
    };
  });

  async function join(e: SubmitEvent) {
    e.preventDefault();
    if (joining()) return;
    setJoining(true);
    setFatal('');
    try {
      rememberName(name());
      const c = await api.join(code(), name());
      saveCredentials(c);
      setCreds(c);
      connect(c);
    } catch (err) {
      setFatal(err instanceof Error ? err.message : String(err));
    } finally {
      setJoining(false);
    }
  }

  async function act(action: Action) {
    const c = creds();
    if (!c) return;
    try {
      await api.act(c, action);
    } catch (err) {
      showError(err instanceof Error ? err.message : String(err));
    }
  }

  async function leave() {
    const c = creds();
    source?.close();
    if (c) {
      await api.act(c, { type: 'leave' }).catch(() => {});
      forgetCredentials(c.code);
    }
    navigate(paths());
  }

  return (
    <main id="main" class="room container">
      <Title>{`Room ${code()}: ${env.VITE_APP_NAME}`}</Title>
      <Show when={ready()} fallback={<p class="muted">Loading...</p>}>
        <Show
          when={room.view() !== null}
          fallback={
            <Show when={!creds()} fallback={<p class="muted">Connecting...</p>}>
              <form class="join-panel" onSubmit={join}>
                <h1>
                  Join room <span class="code">{code()}</span>
                </h1>
                <Show when={fatal()}>
                  <p class="form-error" role="alert">
                    {fatal()}
                  </p>
                </Show>
                <label for="join-name">Your name</label>
                <input
                  id="join-name"
                  name="nickname"
                  autocomplete="nickname"
                  maxlength="20"
                  required
                  value={name()}
                  onInput={(e) => setName(e.currentTarget.value)}
                />
                <button type="submit" class="btn btn--primary" disabled={joining()}>
                  {joining() ? 'Joining...' : 'Join'}
                </button>
                <a class="link" href={paths()}>
                  Back to the start
                </a>
              </form>
            </Show>
          }
        >
          <Game
              view={room.view()!}
              selected={selected()}
              connected={connected()}
              onAct={act}
              onLeave={leave}
              onToggle={(card) =>
                setSelected((s) => {
                  if (s.includes(card)) return s.filter((x) => x !== card);
                  const pick = room.view()?.blackCard?.pick ?? 1;
                  return pick === 1 ? [card] : [...s, card].slice(-pick);
                })
              }
              onError={showError}
            />
        </Show>
      </Show>
      <Show when={error()}>
        <div class="toast" role="alert">
          {error()}
        </div>
      </Show>
    </main>
  );
}
