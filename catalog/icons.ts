// The tool icons: every icon a tool in content/tools.yaml may name (`icon`), as plain data.
//
// Read directly by `npm run check` (rule unknown-icon, tools/lib/refs.ts) and by the app's tools screen (player/src/ui/flow.ts, toolIcon).
// It imports nothing at all, and has no functions: tools/test/imports.test.ts enforces that, so any area may import it.
// A tool without an icon is fine until one is drawn.
//
// How they are drawn (owner's design canvas "Tool icons: one hand, one grid"; hand-drawn SVG, ours to use):
// - a 48 x 48 grid (viewBox 0 0 48 48), 3 units of air at the edges;
// - lines only (fill none), 2 to 2.2 wide, round ends and corners;
// - one detail in the flow's colour: the part that tells the tool apart (`accent`);
// - drawn from the side, as the user holds or sees it;
// - it must read at 64 px (a tile) and 32 px (small: thicker lines, small details dropped).
//
// Each icon is SVG elements for that grid, without colours: whoever draws it wraps them in
// `<svg viewBox="0 0 48 48" fill="none" stroke-linecap="round" stroke-linejoin="round">`, sets `stroke-width`
// to `width` and strokes `lines` in the running-text colour (`--ink-body`) and `accent` in the flow's (`--kind`).
// A `stroke-width` on an element (the hex keys get thinner from long to short) wins over `width`.

export interface ToolIcon {
  /** SVG elements in the running-text colour */
  lines: string;
  /** SVG elements in the flow's colour: the one detail that tells the tool apart */
  accent: string;
  /** line width on the 48 grid where an element sets none */
  width: number;
}

export const TOOL_ICONS: Record<string, ToolIcon> = {
  // accent: the cross
  'screwdriver-cross': {
    width: 2.2,
    lines: '<rect x="18" y="3" width="12" height="18" rx="4"/><path d="M22 7.5v9M26 7.5v9"/><path d="M20 21h8v3h-8z"/><path d="M24 24v14"/><path d="M22.2 38h3.6L24 43z"/>',
    accent: '<path d="M37 34v9M32.5 38.5h9"/>',
  },
  // accent: the hexagon
  'hex-key-set': {
    width: 2.2,
    lines:
      '<path d="M6 35h30a3 3 0 0 1 3 3v3a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-3a3 3 0 0 1 3-3z"/>' +
      '<path d="M9.5 35V11a4 4 0 0 1 4-4h4" stroke-width="3.2"/>' +
      '<path d="M17 35V16.5a3.5 3.5 0 0 1 3.5-3.5H24" stroke-width="2.8"/>' +
      '<path d="M24 35V22a3 3 0 0 1 3-3h3" stroke-width="2.4"/>' +
      '<path d="M31 35v-7.5a2.5 2.5 0 0 1 2.5-2.5H36" stroke-width="2"/>',
    accent: '<path d="M41.5 5.5l3.5 2v4l-3.5 2-3.5-2v-4z" stroke-width="2"/>',
  },
  // accent: the clamp
  'work-stand': {
    width: 2,
    lines:
      '<circle cx="10" cy="26.5" r="8"/><circle cx="38" cy="26.5" r="8"/>' +
      '<path d="M10 26.5L22 29l-3-12zM19 17h13M22 29l11-9M32 16l1 4 5 6.5M15.5 13.5h7M19 13.5V17M32 16v-3.5l3.5-1"/>' +
      '<circle cx="22" cy="29" r="3"/><path d="M22 29l-1.5 4.5"/><path d="M27 19.8v2.6M27 27.6V40M27 40l-10 5M27 40l10 5"/>',
    accent: '<rect x="24.5" y="14.8" width="5" height="5" rx="1.2"/>',
  },
  // a rope from the ceiling, a wheel rim caught in the hook; accent: the hook
  'ceiling-hook': {
    width: 2,
    lines:
      '<path d="M12 4h24M24 4v3"/><circle cx="24" cy="9" r="2"/><path d="M24 11c-2 2.5 2 4.5 0 7s2 4.5 0 7"/>' +
      '<path d="M8 45a11.4 11.4 0 0 1 22 0"/><path d="M10.5 45a9 9 0 0 1 17 0"/>',
    accent: '<path d="M24 25v8a5 5 0 0 1-10 0v-2.5"/>',
  },
  // the bike upside down on its saddle and handlebar; accent: the mat
  'work-mat': {
    width: 2,
    lines:
      '<circle cx="10" cy="18" r="8"/><circle cx="38" cy="18" r="8"/>' +
      '<path d="M10 18L22 15.5L19 27.5zM19 27.5h13M22 15.5L33 24.5M32 28.5L33 24.5L38 18M15.5 32.5h7M19 32.5V27.5M32 28.5V32.5l3.5 .5"/>' +
      '<circle cx="22" cy="15.5" r="3"/><path d="M22 15.5l-1.5-4.5"/>',
    accent: '<rect x="4" y="34.5" width="40" height="4.5" rx="2.25"/>',
  },
};
