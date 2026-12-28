import type { APIHandler } from 'filesystem-routing/api';

import { getRoom } from '../../../../server/game';
import { handle, readJson } from '../../../../server/http';

export const POST: APIHandler = ({ request, params }) =>
  handle(async () =>
    getRoom(params?.code).addPlayer(String((await readJson(request)).name ?? '')),
  );
