const KEY_NAMES = ['Key', 'keynihon'];

const SPECIAL_PLAYERS: { names: string[]; titles: string[] }[] = [
  {
    names: KEY_NAMES,
    titles: ['Public enemy', 'She bullies too much', 'She needs to be humble'],
  },
  {
    names: ['Hawk', 'hawkyrious'],
    titles: [
      'Not a funny guy',
      "Don't let him be the judge",
      'Not a "racist"',
      'Are you gey?',
      'Why am I tired?',
      'Too busy working'
    ],
  },
  {
    names: ['kydros'],
    titles: ['The creator', 'The Supreme Leader', 'Handsome guy', 'Pretends he always wins'],
  },
  {
    names: ['DeSUSSYBAKA', 'dylan'],
    titles: ['Screamer of the group', 'Plays too much Roblox'],
  },
  {
    names: ['EdinCanada', 'ed'],
    titles: ['Capybara farmer', 'Duck'],
  },
];

export const NOT_RIGGED = 'This game is not rigged.';

function normalize(name: string) {
  return name.trim().toLowerCase();
}

function sameName(a: string, b: string) {
  return normalize(a) === normalize(b);
}

export function isKey(name: string): boolean {
  return KEY_NAMES.some((n) => sameName(n, name));
}

export function titlesFor(name: string): readonly string[] {
  return (
    SPECIAL_PLAYERS.find((p) => p.names.some((n) => sameName(n, name)))
      ?.titles ?? []
  );
}

export function playerTitle(
  playerId: string,
  name: string,
): string | undefined {
  const titles = titlesFor(name);
  if (titles.length === 0) return undefined;
  let hash = 0;
  for (const ch of playerId) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return titles[hash % titles.length];
}
