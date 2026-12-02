// 3D to-dos: the planned 3D names (`PLANNED` in catalog/3d.ts) each flow can show, with the cards that use them.
// A flow is a tutorial, a diagnosis or the routine check. Everything it can show counts: the cards and inspections on
// its paths (shared steps and procedures included), every button's solution, and the facts it asks. Not an error and
// not a warning: content may use a planned name, the report lists it so 3D work knows what to build (owner, 2026-12-01).

import type { Content } from './content.js';
import { combined } from './expand.js';
import type { Flows } from './flows.js';
import { factDef } from './refs.js';

export type Name3dKind = 'node' | 'view' | 'clip';

export interface FlowTodo {
  kind: 'tutorial' | 'diagnosis' | 'routine check';
  id: string;
  /** the planned names the flow can show, with the ids of the cards (or inspections, facts) that use them; sorted */
  names: { kind: Name3dKind; name: string; cards: string[] }[];
}

const CATALOG_KEY = { node: 'nodes', view: 'views', clip: 'clips' } as const;

/** The 3D names a definition (card, inspection or fact) uses, wherever it uses them. */
function namesIn(def: any): { kind: Name3dKind; name: string }[] {
  const out: { kind: Name3dKind; name: string }[] = [];
  const animation = (a: any) => {
    if (a?.clip) out.push({ kind: 'clip', name: a.clip });
    if (a?.target) out.push({ kind: 'node', name: a.target });
    if (a?.view) out.push({ kind: 'view', name: a.view });
  };
  for (const n of [...(def?.focus ?? []), ...(def?.show ?? [])]) out.push({ kind: 'node', name: n });
  if (def?.view) out.push({ kind: 'view', name: def.view });
  animation(def?.animation);
  for (const b of def?.buttons ?? []) for (const a of b.solution ?? []) animation(a);
  return out;
}

/** Collects one flow's planned names. */
class Collector {
  private found = new Map<string, { kind: Name3dKind; name: string; cards: Set<string> }>();
  constructor(private c: Content) {}

  /** `pos`: the positions this use stands for (what `<pos>` is filled with); all of them when the flow has no position. */
  add(card: string, def: any, pos?: string): void {
    for (const u of namesIn(def)) {
      const names = u.name.includes('<pos>') ? (pos ? [pos] : this.c.catalog.positions).map((p) => u.name.replaceAll('<pos>', p)) : [u.name];
      for (const name of names) {
        if (!this.c.catalog.planned[CATALOG_KEY[u.kind]].has(name)) continue;
        const key = `${u.kind} ${name}`;
        const e = this.found.get(key) ?? { kind: u.kind, name, cards: new Set<string>() };
        e.cards.add(card);
        this.found.set(key, e);
      }
    }
  }

  fact(key: string, pos?: string): void {
    const f = factDef(this.c, key)?.def;
    if (f) this.add(f.key ?? key, f, pos);
  }

  result(kind: FlowTodo['kind'], id: string): FlowTodo {
    const names = [...this.found.values()].map((e) => ({ kind: e.kind, name: e.name, cards: [...e.cards].sort() }));
    names.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
    return { kind, id, names };
  }
}

const isFact = (k: string) => !k.startsWith('choice.') && !k.startsWith('tool.');

export function todo3d(c: Content, flows: Flows): FlowTodo[] {
  const out: FlowTodo[] = [];
  for (const t of flows.tutorials) {
    const col = new Collector(c);
    for (const p of t.paths) {
      const pos = p.combo.params.pos;
      for (const it of combined(p.run)) {
        // a step's own card shows every button's solution, not only the buttons this path offers
        col.add(it.id, it.def, pos);
      }
      for (const k of p.combo.asked) if (isFact(k)) col.fact(k, pos);
    }
    out.push(col.result('tutorial', t.id));
  }
  for (const d of flows.diagnoses) {
    const col = new Collector(c);
    for (const p of d.paths) {
      const pos = p.combo.params.pos;
      for (const ch of p.run.checks) if (!ch.skipped) col.add(ch.id, ch.def, pos);
      for (const k of p.combo.asked) if (isFact(k)) col.fact(k, pos);
    }
    out.push(col.result('diagnosis', d.id));
  }
  for (const [id, ch] of c.checks) {
    const col = new Collector(c);
    for (const it of ch.def.inspections ?? []) for (const pos of it.pos ?? [undefined]) col.add(it.inspect, c.inspections.get(it.inspect)?.def, pos);
    for (const k of ch.def.questions ?? []) col.fact(k);
    out.push(col.result('routine check', id));
  }
  return out;
}
