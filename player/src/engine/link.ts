// Not written yet: the test in player/test/link.test.ts comes first.
import type { Recording } from './journey.js';

export function encodeLink(_baseUrl: string, _recording: Recording, _contentHash: string): string {
  return '';
}

export function decodeLink(_hash: string): { hash: string; recording: Recording } | null {
  return null;
}
