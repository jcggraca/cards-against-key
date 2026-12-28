import type { APIHandler } from 'filesystem-routing/api';

import type { Action } from '../../../../lib/types';
import { getRoom } from '../../../../server/game';
import { handle, readJson } from '../../../../server/http';

export const POST: APIHandler = ({ request, params }) =>
  handle(async () => {
    const body = await readJson(request);
    const action = (body.action ?? {}) as Action;
    getRoom(params?.code).act(String(body.token ?? ''), action);
  });
