import type { APIHandler } from 'filesystem-routing/api';

import { createRoom, cleanName, publicRoomCount } from '../../server/game';
import { handle, readJson } from '../../server/http';

export const POST: APIHandler = ({ request }) =>
  handle(async () => {
    const body = await readJson(request);
    const name = cleanName(body.name);
    return createRoom(body.isPublic === true).addPlayer(name);
  });

export const GET: APIHandler = () => Response.json(publicRoomCount());
