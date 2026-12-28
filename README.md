# Cards Against Key

An online fill-in-the-blank party game for 3 to 10 players.

Each round one player is the judge and reads a black card. Everyone else plays
white cards to fill its blanks, and the judge picks the funniest one. Some
black cards need two or three white cards, played in order. The first player
to reach the target score wins.

## Playing

You can play in three ways:

- Play with randoms: join a public room with a free seat, or open a new one.
- Create a room: get a 5-letter code to share with friends. You can also let
  randoms join.
- Join with a code: type the code, or open an invite link like `/room/ABCDE`.

The host sets the target score, can make the room public or private, can
remove players and starts the game when 3 or more players are in.

Each browser tab is a separate player, and reloading keeps your seat. To try
it alone, open three tabs.

## Running

```bash
pnpm install
pnpm dev
pnpm test
```

The dev server runs at http://localhost:3000.

## Notes

Rooms are kept in the server's memory, so restarting the server clears them.
Run a single server process.

## License

Copyright 2026 João Graça (https://joaograca.dev/).

This project is licensed under the
[PolyForm Noncommercial License 1.0.0](LICENSE.md). You can use, change and
share it for any noncommercial purpose, as long as you keep the
`Required Notice` line from the license file. Commercial use is not allowed.
