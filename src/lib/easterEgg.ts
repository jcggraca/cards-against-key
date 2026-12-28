export const KEY_TITLES = [
  'Public enemy',
  'She bullies too much',
  'She needs to be humble',
] as const;

export const NOT_RIGGED = 'This game is not rigged.';

export function isKey(name: string): boolean {
  return name.trim().toLowerCase() === 'key';
}

export function keyTitle(playerId: string): string {
  let hash = 0;
  for (const ch of playerId) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return KEY_TITLES[hash % KEY_TITLES.length];
}
