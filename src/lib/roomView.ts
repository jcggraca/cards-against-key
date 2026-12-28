import { createStore, reconcile } from 'solid-js';

import type { RoomView } from './types';

export function createRoomView() {
  const [room, setRoom] = createStore<{ view: RoomView | null }>({ view: null });
  return {
    view: () => room.view,
    update(next: RoomView) {
      setRoom((r) => {
        if (r.view) reconcile(next, 'id')(r.view);
        else r.view = next;
      });
    },
    clear() {
      setRoom((r) => {
        r.view = null;
      });
    },
  };
}
