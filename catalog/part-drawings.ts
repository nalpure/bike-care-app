// The drawings of the finder: one scene per slot whose part a guide asks for, put together from a family's variants
// (content/families.yaml, drawing: body, cable, mount, barrel, switch). Plain data like catalog/icons.ts: it imports
// nothing and has no functions. player/src/ui/part.ts puts the layers together, in this order: scene, mount, cage,
// body, barrel, switch, cable. Colours come from the classes (player/src/part.css); `pd-part` is the part itself.
//
// Every shape is schematic: a drawing shows where to look, not what a real part looks like in detail. What differs
// between two variants must be what a look point names.

/** label x, label y, then the point it marks */
export type Mark = [number, number, number, number];

export interface PartDrawing {
  /** the viewBox */
  box: string;
  /** what is around the part */
  scene: string;
  /** under every body */
  cage: string;
  body: Record<string, string>;
  /** none: a battery instead */
  cable: Record<string, string>;
  mount: Record<string, string>;
  barrel: string;
  switch: string;
  /** where each look point (`at`) is marked; the cable's place depends on how it runs */
  marks: { cable: Record<string, Mark>; mount: Mark; barrel: Mark; switch: Mark; body: Mark };
}

export const PART_DRAWINGS: Record<string, PartDrawing> = {
  // from the right side of the bike: the sprockets, the frame towards the top right, the part below
  'drive.rear_derailleur_model': {
    box: '20 0 320 284',
    scene: `<path class="pd-frame" d="M196 62L360 40M196 62L330 -20"/>
      <circle class="pd-sprocket" cx="196" cy="62" r="88"/>
      <circle class="pd-sprocket" cx="196" cy="62" r="79"/>
      <circle class="pd-sprocket" cx="196" cy="62" r="70"/>
      <circle class="pd-sprocket" cx="196" cy="62" r="61"/>
      <circle class="pd-sprocket" cx="196" cy="62" r="52"/>
      <circle class="pd-sprocket" cx="196" cy="62" r="43"/>
      <circle class="pd-sprocket" cx="196" cy="62" r="34"/>
      <circle class="pd-sprocket" cx="196" cy="62" r="25"/>
      <circle class="pd-axle" cx="196" cy="62" r="13"/>
      <path class="pd-chain" d="M109 66C112 120 128 168 153 182M228 250C262 236 300 232 346 224"/>`,
    cage: `<path class="pd-part pd-arm" d="M168 184L214 246"/>
      <circle class="pd-wheel" cx="168" cy="184" r="15"/><circle class="pd-hole" cx="168" cy="184" r="4"/>
      <circle class="pd-wheel" cx="214" cy="246" r="15"/><circle class="pd-hole" cx="214" cy="246" r="4"/>`,
    body: {
      plain: `<path class="pd-part" d="M148 98L208 108L194 172L134 158Z"/>
      <circle class="pd-part" cx="180" cy="112" r="17"/><circle class="pd-hole" cx="180" cy="112" r="6"/>`,
      slim: `<path class="pd-part" d="M164 100L212 108L200 174L146 160Q142 124 164 100Z"/>
      <circle class="pd-part" cx="186" cy="112" r="17"/><circle class="pd-hole" cx="186" cy="112" r="6"/>`,
      sram: `<path class="pd-part" d="M146 104L206 96L212 168L152 176Z"/>
      <path class="pd-edge" d="M152 126L208 119M150 150L210 143"/>
      <circle class="pd-part" cx="186" cy="106" r="17"/><circle class="pd-hole" cx="186" cy="106" r="6"/>`,
    },
    cable: {
      front: '<path class="pd-cable" d="M352 22C240 0 120 30 112 92Q110 128 150 130"/>',
      rear: '<path class="pd-cable" d="M352 22C170 -18 44 50 72 126Q82 152 112 150L140 146"/>',
      none: '<rect class="pd-battery" x="146" y="118" width="44" height="34" rx="6"/><path class="pd-edge" d="M170 123L162 136H172L165 147"/>',
    },
    mount: {
      hanger: '<path class="pd-hanger" d="M184 52L210 54L200 118L176 118Z"/>',
      axle: '<circle class="pd-hanger" cx="196" cy="62" r="27"/><path class="pd-hanger" d="M176 78L214 82L204 118L172 116Z"/><circle class="pd-axle" cx="196" cy="62" r="13"/>',
    },
    barrel: '<path class="pd-part" d="M100 141L128 137L131 155L103 159Z"/><path class="pd-edge" d="M107 141L110 157M114 140L117 156M121 139L124 155"/>',
    switch: '<circle class="pd-part" cx="176" cy="150" r="9"/><path class="pd-lever" d="M176 150L204 160"/>',
    marks: {
      cable: { front: [60, 62, 113, 84], rear: [44, 52, 73, 88], none: [60, 90, 148, 128] },
      mount: [286, 112, 206, 88],
      barrel: [56, 200, 112, 152],
      switch: [286, 176, 203, 159],
      body: [60, 212, 150, 158],
    },
  },
};
