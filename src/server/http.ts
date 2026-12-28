import 'server-only';

import { GameError } from './game';

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    return body && typeof body === 'object' ? body : {};
  } catch {
    return {};
  }
}

export async function handle(fn: () => unknown | Promise<unknown>) {
  try {
    const result = await fn();
    return Response.json(result ?? { ok: true });
  } catch (err) {
    if (err instanceof GameError)
      return Response.json({ error: err.message }, { status: err.status });
    console.error(err);
    return Response.json({ error: 'Something went wrong' }, { status: 500 });
  }
}
