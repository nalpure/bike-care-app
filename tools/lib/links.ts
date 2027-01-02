// Nothing here yet: npm run links.

export interface LinkResult {
  url: string;
  /** the manuals that name it */
  manuals: string[];
  state: 'ok' | 'gone' | 'could not check';
  /** in words: the status, where it moved, why it could not be checked */
  note: string;
}

export async function checkLinks(_manuals: Array<{ id: string; url: string }>, _ask: typeof fetch, _pause: () => Promise<void>): Promise<LinkResult[]> {
  return [];
}
