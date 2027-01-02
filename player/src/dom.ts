// Tiny DOM helper: h('button.btn.primary', { onclick }, 'Next'). Text is always set as text, never as HTML.

type Child = Node | string | number | false | null | undefined | Child[];
type Attrs = Record<string, any>;

export function h(spec: string, attrs?: Attrs | Child, ...children: Child[]): HTMLElement {
  if (attrs !== undefined && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) {
    children.unshift(attrs as Child);
    attrs = undefined;
  }
  const [tag, ...classes] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries((attrs as Attrs) ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = [el.className, v].filter(Boolean).join(' ');
    // through el.style: the test build's Content-Security-Policy blocks a style attribute set as text
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'value') (el as HTMLInputElement).value = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  append(el, children);
  return el;
}

function append(el: HTMLElement, children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(c instanceof Node ? c : String(c));
  }
}

/** An inline SVG icon from path data. */
export function icon(paths: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of paths.split('|')) {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d);
    svg.append(p);
  }
  return svg;
}

/** Icons of the bike's systems, by the icon id the bundle gives each system (content/facts.yaml, systems). */
export const SYSTEM_ICON: Record<string, string> = {
  // a frame without wheels: stays, seat tube with its saddle, top tube, down tube, and a head tube that runs on into the fork
  frame: 'M2.8 17H10.6L8.2 8.2ZM8.2 8.2H17.2M10.6 17L18 10.6M16.6 6L19.4 15.1M8.2 8.2L7.5 5.6M5.8 5.6h3.4',
  // a handlebar seen from above, on its stem
  cockpit: 'M3 9c3 0 4 2 9 2s6-2 9-2|M12 11v8|M10 19h4',
  drivetrain: 'M8 12m-4.5 0a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0|M18 15m-2.5 0a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0|M8 7.5L18 12.5|M8 16.5L18 17.5',
  // a brake disc with its caliper
  brakes: 'M12 12m-7 0a7 7 0 1 0 14 0a7 7 0 1 0-14 0|M12 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0|M16.5 4.5l3-1.5 1.5 3-3 1.5',
  // a wheel with its hub and crossed spokes
  wheels: 'M12 12m-9.2 0a9.2 9.2 0 1 0 18.4 0a9.2 9.2 0 1 0-18.4 0M12 12m-1.6 0a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0M12.6 13.5L21.2 12M11.4 13.5L18.5 18.5M10.5 12.6L12 21.2M10.5 11.4L5.5 18.5M11.4 10.5L2.8 12M12.6 10.5L5.5 5.5M13.5 11.4L12 2.8M13.5 12.6L18.5 5.5',
  // a lightning bolt
  esystem: 'M13 3L6 13h5l-1 8 7-10h-5z',
  // a shock: an eye at each end, a coil between them
  suspension: 'M4.6 19.4m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0M19.4 4.6m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0M4.8 13.3L12.7 17.3M7 11.1L14.8 15.1M9.2 8.9L17 12.9M11.3 6.7L19.2 10.7',
};

export const ICON = {
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12|M18 6L6 18',
  plus: 'M12 5v14|M5 12h14',
  minus: 'M5 12h14',
  // three dots: a menu
  more: 'M5 12h.01|M12 12h.01|M19 12h.01',
  pencil: 'M4 20l1-4.5L16.5 4l3.5 3.5L8.5 19z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  // a heart with a pulse: Care, the first tab
  care: 'M20.4 8.8A4.9 4.9 0 0 0 12 5.6a4.9 4.9 0 0 0-8.4 3.2c0 5.2 8.4 11 8.4 11s8.4-5.8 8.4-11z|M4.5 12.5h4l1.6-2.6 2.6 5 1.6-2.4h5.2',
  chevron: 'M9 5l7 7-7 7',
  // a bike from the side: two wheels, a diamond frame, saddle, fork and handlebar
  garage: 'M5.5 16m-3.5 0a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0|M18.5 16m-3.5 0a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0|M5.5 16L9.2 9.5H15.6L11.5 16Z|M11.5 16L8.7 7.5|M7.2 7.5h3|M18.5 16L15.4 7.2h2.3',
  trash: 'M4 7h16|M9 7V4.5h6V7|M6.5 7l1 13h9l1-13|M10 11v5.5M14 11v5.5',
  shop: 'M5 8h14l-1 11H6z|M9 8V6a3 3 0 0 1 6 0v2',
  notes: 'M6 3h9l4 4v14H6z|M14 3v5h5|M9 13h7M9 17h5',
  ask: 'M4 5h16v11H9l-5 4z|M9 10h.01M12 10h.01M15 10h.01',
  // two sparkles: the usual sign of an AI helper
  ai: 'M10 3.5l1.9 5.6 5.6 1.9-5.6 1.9L10 18.5l-1.9-5.6L2.5 11l5.6-1.9z|M18.5 3l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z|M18 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z',
  // a circle with an i: "what is this?" on a tool tile
  info: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0-18 0|M12 11v5|M12 8h.01',
  // a bare question mark, no circle
  help: 'M8.5 8.6a3.6 3.6 0 0 1 7 1.1c0 2.4-3.5 3.1-3.5 5.3|M12 19.5h.01',
  up: 'M5 15l7-7 7 7',
  down: 'M6 9l6 6 6-6',
  /** an arrow up: the swipe hint */
  swipe: 'M12 19V5|M6 11l6-6 6 6',
  send: 'M4 12l16-8-6 16-2.5-6.5z|M11.5 13.5L20 4',
  /** a warning triangle: a finding that needs work */
  warn: 'M12 3l10 18H2z|M12 10v4|M12 17.5h.01',
  /** the three kinds of flow, each its own symbol */
  routine: 'M8 4h8v3H8z|M8 5.5H5.5V21h13V5.5H16|M8.5 13.5l2.5 2.5 4.5-5',
  diagnosis: 'M10.5 10.5m-6 0a6 6 0 1 0 12 0a6 6 0 1 0-12 0|M15 15l5 5',
  tutorial: 'M14.7 6.3a4 4 0 0 0-5.2 5.2L4 17l3 3 5.5-5.5a4 4 0 0 0 5.2-5.2l-2.6 2.6-2.4-.6-.6-2.4z',
};

/** The name and symbol of each kind of flow, for chips and doors. */
export const KIND: Record<'routine' | 'diagnosis' | 'tutorial', { name: string; icon: string }> = {
  routine: { name: 'Routine check', icon: ICON.routine },
  diagnosis: { name: 'Diagnosis', icon: ICON.diagnosis },
  tutorial: { name: 'Tutorial', icon: ICON.tutorial },
};
