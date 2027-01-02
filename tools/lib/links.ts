// Do the links to the makers' manuals (content/manuals.yaml) still answer? One request per document, one after another,
// under our own name. A site that refuses, is down or asks for a browser is "could not check", never "gone".

export interface LinkResult {
  url: string;
  /** the manuals that name it */
  manuals: string[];
  state: 'ok' | 'gone' | 'could not check';
  /** in words: the status, where it moved, why it could not be checked */
  note: string;
}

export async function checkLinks(manuals: Array<{ id: string; url: string }>, ask: typeof fetch, pause: () => Promise<void>): Promise<LinkResult[]> {
  const docs = new Map<string, string[]>();
  for (const m of manuals) {
    const url = m.url.split('#')[0];
    docs.set(url, [...(docs.get(url) ?? []), m.id]);
  }
  const out: LinkResult[] = [];
  for (const [url, ids] of docs) {
    if (out.length) await pause();
    out.push({ url, manuals: ids, ...(await askOne(url, ask)) });
  }
  return out;
}

async function askOne(url: string, ask: typeof fetch): Promise<Pick<LinkResult, 'state' | 'note'>> {
  let r: Response;
  try {
    r = await ask(url, { headers: { 'user-agent': 'manual-link-check' }, signal: AbortSignal.timeout(20_000) });
  } catch (e) {
    return { state: 'could not check', note: `no answer (${(e as Error).message})` };
  }
  await r.body?.cancel(); // the answer's head is enough: the document itself is not fetched
  if (r.status === 404 || r.status === 410) return { state: 'gone', note: `status ${r.status}` };
  if (!r.ok) return { state: 'could not check', note: `status ${r.status}` };
  if (/\.pdf$/i.test(url) && !/pdf|octet-stream/.test(r.headers.get('content-type') ?? '')) return { state: 'gone', note: 'answers with something that is not a PDF' };
  return { state: 'ok', note: r.redirected ? `moved to ${r.url}` : '' };
}
