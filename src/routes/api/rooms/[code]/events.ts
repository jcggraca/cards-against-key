import type { APIHandler } from 'filesystem-routing/api';

import { GameError, getRoom } from '../../../../server/game';

const HEADERS = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  Connection: 'keep-alive',
  'X-Accel-Buffering': 'no',
};

export const GET: APIHandler = ({ request, params }) => {
  const token = new URL(request.url).searchParams.get('token');
  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
          );
        } catch {
          cleanup();
        }
      };
      const fatal = (message: string) => {
        send('fatal', { message });
        try {
          controller.close();
        } catch {}
      };

      let unsubscribe: () => void;
      try {
        const room = getRoom(params?.code);
        unsubscribe = room.subscribe(token, (view) => {
          if (!view.you.id) {
            cleanup();
            fatal('You are no longer in this room');
          } else send('state', view);
        });
      } catch (err) {
        fatal(err instanceof GameError ? err.message : 'Could not connect');
        return;
      }
      const ping = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(': ping\n\n'));
        } catch {
          cleanup();
        }
      }, 20_000);
      cleanup = () => {
        clearInterval(ping);
        unsubscribe();
      };
      request.signal?.addEventListener('abort', () => cleanup());
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, { headers: HEADERS });
};
