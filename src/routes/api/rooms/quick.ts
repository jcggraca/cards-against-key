import type { APIHandler } from 'filesystem-routing/api';

import { quickMatch } from '../../../server/game';
import { handle, readJson } from '../../../server/http';

export const POST: APIHandler = ({ request }) =>
  handle(async () => quickMatch(String((await readJson(request)).name ?? '')));
