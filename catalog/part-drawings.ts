// The drawings of the finder: one scene per slot whose part a guide asks for, put together from a family's variants
// (content/families.yaml, drawing: body, cable, mount, barrel, switch), and a small bike that says where things are.
// Plain data like catalog/icons.ts: it imports nothing and has no functions. player/src/ui/part.ts puts the layers
// together, in this order: scene, mount, cage, body, switch, cable, barrel. Colours come from the classes
// (player/src/part.css); `pd-part` is the part itself.
//
// Every shape is schematic: a drawing shows where to look, not what a real part looks like in detail. What differs
// between two variants must be what a look point names. Drawn after the makers' manuals, seen from the right, the
// bike's front to the right; no picture of theirs is here:
// - The cable comes from behind in every manual looked at, on two ways: in a wide loop, straight into the part
//   (Shimano DM-GN0001 road, SRAM 1x road, microSHIFT M21), or in a short one, from above into an arm (Shimano SHADOW
//   in DM-GN0001 and DM-MARD001, SRAM 1x MTB).
// - The ribbed knob sits at that end (DM-GN0001 road, SRAM 1x road).
// - The ON/OFF lever stands on top of the round end the cage hangs on (DM-MARD001, drawn in its ON position).

/** label x, label y, then the point it marks */
export type Mark = [number, number, number, number];

export interface PartDrawing {
  /** the viewBox */
  box: string;
  /** how much of the drawing a comparison shows around a mark: width and height */
  zoom: [number, number];
  /** what is around the part */
  scene: string;
  /** under every body */
  cage: string;
  body: Record<string, string>;
  /** with the arm it goes into; none: a battery instead */
  cable: Record<string, string>;
  mount: Record<string, string>;
  /** by the way the cable comes, whose end it sits on */
  barrel: Record<string, string>;
  switch: string;
  /** where each look point (`at`) is marked; the cable's and the knob's place depend on how the cable runs */
  marks: { cable: Record<string, Mark>; barrel: Record<string, Mark>; mount: Mark; switch: Mark; body: Mark };
}

export const PART_DRAWINGS: Record<string, PartDrawing> = {
  'drive.rear_derailleur_model': {
    box: '0 0 340 290',
    zoom: [132, 118],
    scene: `<circle class="pd-sprocket" cx="186" cy="62" r="94"/>
      <circle class="pd-sprocket" cx="186" cy="62" r="84"/>
      <circle class="pd-sprocket" cx="186" cy="62" r="74"/>
      <circle class="pd-sprocket" cx="186" cy="62" r="64"/>
      <circle class="pd-sprocket" cx="186" cy="62" r="54"/>
      <circle class="pd-sprocket" cx="186" cy="62" r="44"/>
      <circle class="pd-sprocket" cx="186" cy="62" r="34"/>
      <circle class="pd-sprocket" cx="186" cy="62" r="24"/>
      <path class="pd-frame" d="M186 62L740 132M186 62L340 -124"/>
      <circle class="pd-axle" cx="186" cy="62" r="13"/>
      <path class="pd-chain" d="M740 50L190 -2M228 112C240 140 236 168 230 184C222 206 206 214 211 244C216 262 236 262 254 260L740 187"/>`,
    cage: `<path class="pd-part pd-arm" d="M214 178L228 246"/>
      <circle class="pd-wheel" cx="212" cy="186" r="15"/><circle class="pd-hole" cx="212" cy="186" r="4"/>
      <circle class="pd-wheel" cx="229" cy="246" r="15"/><circle class="pd-hole" cx="229" cy="246" r="4"/>`,
    body: {
      plain: `<path class="pd-part" d="M164 104L186 100L236 144L232 168L204 176L158 138Z"/>
      <path class="pd-edge" d="M176 120L222 158"/>
      <circle class="pd-part" cx="218" cy="160" r="17"/><circle class="pd-hole" cx="218" cy="160" r="5"/>
      <circle class="pd-part" cx="178" cy="112" r="15"/><circle class="pd-hole" cx="178" cy="112" r="5"/>`,
      slim: `<path class="pd-part" d="M160 112L184 104L232 140L214 176L164 142Z"/>
      <path class="pd-edge" d="M172 128L206 156"/>
      <circle class="pd-part" cx="218" cy="160" r="26"/><circle class="pd-edge" cx="220" cy="162" r="12"/>
      <circle class="pd-part" cx="178" cy="112" r="15"/><circle class="pd-hole" cx="178" cy="112" r="5"/>`,
      sram: `<path class="pd-part" d="M156 100L190 98L240 140L244 172L206 186L160 146Z"/>
      <path class="pd-edge" d="M168 138L210 170M186 122L236 152"/>
      <circle class="pd-part" cx="222" cy="164" r="21"/><circle class="pd-hole" cx="222" cy="164" r="6"/>
      <circle class="pd-part" cx="178" cy="112" r="15"/><circle class="pd-hole" cx="178" cy="112" r="5"/>`,
    },
    cable: {
      front: `<path class="pd-part" d="M176 104L122 112L117 128L128 134L172 132Z"/>
      <path class="pd-cable" d="M262 74C214 30 128 34 122 110"/><path class="pd-cap" d="M122 112L122 97"/>`,
      rear: `<path class="pd-part" d="M168 112L128 136L134 152L172 142Z"/>
      <path class="pd-cable" d="M262 74C190 6 36 16 44 104C48 138 80 150 122 146"/><path class="pd-cap" d="M126 146L111 147"/>`,
      none: '<rect class="pd-battery" x="130" y="122" width="44" height="34" rx="6"/><path class="pd-edge" d="M154 127L146 140H156L149 151"/>',
    },
    mount: {
      hanger: '<path class="pd-hanger" d="M172 52L200 54L196 124L164 124Z"/>',
      axle: '<path class="pd-part" d="M154 62A32 32 0 0 1 218 62L200 124L160 124Z"/><circle class="pd-axle" cx="186" cy="62" r="15"/>',
    },
    barrel: {
      front: '<path class="pd-part" d="M113 88L131 88L130 110L114 110Z"/><path class="pd-edge" d="M118 90V108M122 90V108M126 90V108"/>',
      rear: '<path class="pd-part" d="M100 138L124 135L126 155L102 158Z"/><path class="pd-edge" d="M103 142L124 139.500M103.500 147L125 144.500M104 152L125.500 149.500"/>',
    },
    switch: '<path class="pd-lever" d="M222 140L229 116"/><path class="pd-levertop" d="M222 140L229 116"/>',
    marks: {
      cable: { front: [56, 60, 122, 92], rear: [56, 190, 62, 134], none: [60, 190, 140, 146] },
      barrel: { front: [52, 120, 113, 100], rear: [104, 212, 112, 156] },
      mount: [300, 40, 192, 86],
      switch: [300, 118, 227, 130],
      body: [300, 176, 206, 138],
    },
  },
};

/** The whole bike from the right, and the places on it: a slot, or a kind of part in content/part-words.yaml. */
export const BIKE_PLACES: { box: string; bike: string; places: Record<string, [number, number]> } = {
  box: '0 0 120 76',
  bike: `<circle cx="26" cy="50" r="20"/><circle cx="94" cy="50" r="20"/>
    <path d="M26 50L42 22H78L54 52ZM38 14L54 52M33 14H43M26 50H54M94 50L78 20L76 11H85"/>
    <circle cx="54" cy="52" r="6"/><circle cx="26" cy="50" r="5"/>`,
  places: {
    'drive.rear_derailleur_model': [28, 60],
    shifter: [84, 11],
    sprockets: [26, 50],
    'front-derailleur': [51, 43],
    chain: [41, 57],
    crankset: [54, 52],
  },
};

/**
 * How to count the sprockets: seen from behind, the smallest on the right. Only the first three and the last are drawn,
 * so the picture holds no number to copy.
 */
export const SPROCKETS_BEHIND = {
  box: '0 0 320 136',
  lines: `<path class="pb-tyre" d="M30 0V136M74 0V136"/><path class="pd-frame" d="M300 8V92"/><path class="pb-axle" d="M100 68H300"/>
    <path class="pb-ring" d="M112 10V126M128 16V120"/>
    <path class="pb-ring pb-first" d="M222 43V93M240 48V88M258 52V84"/>
    <circle class="pb-dot" cx="158" cy="68" r="3"/><circle class="pb-dot" cx="175" cy="68" r="3"/><circle class="pb-dot" cx="192" cy="68" r="3"/>
    <text x="258" y="114">1</text><text x="240" y="114">2</text><text x="222" y="114">3</text>`,
};
