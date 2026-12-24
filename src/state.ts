// Day 24 — shared state + the pure cadence math.
// Everything the bench, field and show agree on lives here; the physics functions are
// pure so they can be unit-checked in Node before any UI trusts them.

export type Caliber = 2 | 4 | 6; // shell diameter, inches
export type FuseColor = 'green' | 'yellow' | 'pink';
export type PatternId =
  | 'peony'
  | 'ring'
  | 'smiley'
  | 'heart'
  | 'star'
  | 'double'
  | 'palm'
  | 'crossette'
  | 'brocade'
  | 'multibreak';

/** Visco fuse burn rate, seconds per FOOT (Creswood Corners convention). */
export const FUSE_RATE_S_PER_FT: Record<FuseColor, number> = {
  green: 30,
  yellow: 20,
  pink: 10,
};

export const FUSE_LABEL: Record<FuseColor, string> = {
  green: 'GREEN 30s/ft',
  yellow: 'YELLOW 20s/ft',
  pink: 'PINK 10s/ft',
};

/** Per-caliber lift-charge safe band, grams [min, max]. */
export const POWDER_BAND: Record<Caliber, [number, number]> = {
  2: [20, 60],
  4: [80, 200],
  6: [200, 450],
};

/** Nominal burst altitude, feet: shell diameter (in) x 100 (display rule of thumb). */
export function nominalApexFt(caliber: Caliber): number {
  return caliber * 100;
}

/** Apex altitude in meters for a caliber + lift-charge grams (band edges = 0.6x/1.4x). */
export function apexMeters(caliber: Caliber, powderG: number): number {
  const [lo, hi] = POWDER_BAND[caliber];
  const t = clamp01((powderG - lo) / (hi - lo));
  const ft = nominalApexFt(caliber) * (0.6 + 0.8 * t);
  return ft * 0.3048;
}

/** Launch speed (m/s) that reaches `h` ballistically, and time to apex (s). */
export function flight(hM: number): { v0: number; tApex: number } {
  const g = 9.81;
  const v0 = Math.sqrt(2 * g * Math.max(hM, 0.01));
  return { v0, tApex: v0 / g };
}

/** Delay-fuse burn time in seconds for a cut length in feet. */
export function fuseSeconds(color: FuseColor, feet: number): number {
  return FUSE_RATE_S_PER_FT[color] * feet;
}

/** Height (m) of the burst at fuse time t on the ballistic arc (works past apex too). */
export function burstHeightM(hApex: number, tFuse: number): number {
  const g = 9.81;
  const { v0 } = flight(hApex);
  const h = v0 * tFuse - 0.5 * g * tFuse * tFuse;
  return Math.max(h, 0);
}

/** Trajectory sample points for the ghost arc: [x, y] meters from the mortar mouth. */
export function arcPoints(hApex: number, steps = 48): Array<[number, number]> {
  const g = 9.81;
  const { v0 } = flight(hApex);
  const tApex = v0 / g;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * tApex;
    pts.push([0, v0 * t - 0.5 * g * t * t]);
  }
  return pts;
}

export interface ShellSpec {
  id: number;
  name: string;
  caliber: Caliber;
  powderG: number; // lift charge, grams
  fuseColor: FuseColor;
  fuseFt: number; // time-delay fuse cut length, feet
  pattern: PatternId;
  /** hex colors per star zone, index = zone */
  zoneColors: string[];
  burstCharge: boolean;
  hasClay: boolean;
}

export interface PatternDef {
  id: PatternId;
  label: string;
  zones: number; // star zones the pattern splits into
  stars: number; // total stars
  trails: boolean; // spark trails on stars
  splits: boolean; // crossette: stars split into 4
  breaks: number; // multibreak: sequential inner bursts
  // look-dev per the shell visual-effects grammar (research/day24-fireworks.md):
  // peonies are many small tailless stars; chrysanthemum/willow/kamuro burn
  // long with trails; palms are few big comets
  life?: number; // star burn-time multiplier
  size?: number; // star size multiplier
  tail?: number; // trail density (0 = tailless peony, 1 = chrysanthemum, >1 = kamuro glitter)
}

export const PATTERNS: Record<PatternId, PatternDef> = {
  peony: { id: 'peony', label: 'Peony', zones: 1, stars: 48, trails: false, splits: false, breaks: 1, life: 1.0, size: 0.75 },
  ring: { id: 'ring', label: 'Ring', zones: 1, stars: 32, trails: false, splits: false, breaks: 1, life: 1.1, size: 0.9 },
  smiley: { id: 'smiley', label: 'Smiley', zones: 2, stars: 40, trails: false, splits: false, breaks: 1, life: 1.1, size: 0.9 },
  heart: { id: 'heart', label: 'Heart', zones: 1, stars: 40, trails: false, splits: false, breaks: 1, life: 1.1, size: 0.9 },
  star: { id: 'star', label: 'Star', zones: 2, stars: 36, trails: false, splits: false, breaks: 1, life: 1.1, size: 0.95 },
  double: { id: 'double', label: 'Double ring', zones: 2, stars: 44, trails: false, splits: false, breaks: 1, life: 1.2, size: 0.85 },
  palm: { id: 'palm', label: 'Palm', zones: 1, stars: 12, trails: true, splits: false, breaks: 1, life: 1.7, size: 2.1, tail: 1 },
  crossette: { id: 'crossette', label: 'Crossette', zones: 1, stars: 16, trails: false, splits: true, breaks: 1, life: 1.0, size: 1.5 },
  brocade: { id: 'brocade', label: 'Brocade crown', zones: 1, stars: 56, trails: true, splits: false, breaks: 1, life: 2.7, size: 0.7, tail: 1.25 },
  multibreak: { id: 'multibreak', label: 'Multibreak', zones: 2, stars: 32, trails: false, splits: false, breaks: 3, life: 1.0, size: 0.9 },
};

/** Star-zone colors offered by the metal jars (color producer per Compound Interest chart). */
export const METAL_JARS: Array<{ id: string; label: string; color: string; note: string }> = [
  { id: 'sr', label: 'STRONTIUM', color: '#ff2a1a', note: 'red' },
  { id: 'ca', label: 'CALCIUM', color: '#ff8820', note: 'orange' },
  { id: 'na', label: 'SODIUM', color: '#ffd21a', note: 'yellow' },
  { id: 'ba', label: 'BARIUM', color: '#2ecc40', note: 'green' },
  { id: 'cu', label: 'COPPER', color: '#2a7fff', note: 'blue' },
  { id: 'mg', label: 'MAGNESIUM', color: '#f4f6f8', note: 'white flash' },
  { id: 'ti', label: 'TITANIUM', color: '#e8c46a', note: 'gold trail' },
];

/**
 * Star bed layout for a pattern, unit coordinates (y up, pattern plane = XY so the
 * break draws its shape facing the audience). Shared by the bench cutaway and the
 * show sim — one source of truth for "what shape is in this shell".
 */
export function starLayout(pattern: PatternId, n: number): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  const fib = (count: number, cx = 0, cy = 0, cz = 0, s = 1): void => {
    for (let i = 0; i < count; i++) {
      const y = 1 - (2 * (i + 0.5)) / count;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const phi = i * 2.39996323;
      out.push([cx + Math.cos(phi) * r * s, cy + y * s, cz + Math.sin(phi) * r * s]);
    }
  };
  const circle = (count: number, radius: number, cx = 0, cy = 0): void => {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      out.push([cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, 0]);
    }
  };
  switch (pattern) {
    case 'peony':
      fib(n);
      break;
    case 'brocade':
      fib(n);
      break;
    case 'ring':
      circle(n, 1);
      break;
    case 'double': {
      const half = Math.floor(n / 2);
      circle(half, 0.55);
      circle(n - half, 1);
      break;
    }
    case 'smiley': {
      const face = Math.floor(n * 0.6);
      circle(face, 1);
      const eyes = Math.floor(n * 0.16);
      for (let i = 0; i < eyes; i++) {
        const side = i % 2 === 0 ? -0.35 : 0.35;
        out.push([side, 0.35 + (i >> 1) * 0.001, 0]);
      }
      const mouth = n - face - eyes;
      for (let i = 0; i < mouth; i++) {
        const a = Math.PI * (1.15 + (0.7 * i) / Math.max(1, mouth - 1));
        out.push([Math.cos(a) * 0.6, -0.25 + Math.sin(a) * 0.35, 0]);
      }
      break;
    }
    case 'heart': {
      for (let i = 0; i < n; i++) {
        const t = (i / n) * Math.PI * 2;
        const x = 16 * Math.pow(Math.sin(t), 3);
        const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        out.push([x / 17, y / 17 + 0.1, 0]);
      }
      break;
    }
    case 'star': {
      // 5-point star: walk the 10-vertex outline
      const verts: Array<[number, number]> = [];
      for (let k = 0; k < 10; k++) {
        const a = -Math.PI / 2 + (k * Math.PI) / 5;
        const r = k % 2 === 0 ? 1 : 0.45;
        verts.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      for (let i = 0; i < n; i++) {
        const t = (i / n) * 10;
        const k0 = Math.floor(t) % 10;
        const k1 = (k0 + 1) % 10;
        const f = t - Math.floor(t);
        const v0 = verts[k0] ?? [0, 0];
        const v1 = verts[k1] ?? [0, 0];
        out.push([v0[0] + (v1[0] - v0[0]) * f, v0[1] + (v1[1] - v0[1]) * f, 0]);
      }
      break;
    }
    case 'palm': {
      const trunk = Math.floor(n * 0.4);
      for (let i = 0; i < trunk; i++) out.push([0, -1 + (i / trunk) * 1.1, 0]);
      const fronds = n - trunk;
      for (let i = 0; i < fronds; i++) {
        const f = i % 6;
        const a = Math.PI * (0.15 + (0.7 * f) / 5);
        const reach = 0.9;
        const t = Math.floor(i / 6) / 3;
        out.push([Math.cos(a) * reach * t, 0.1 + Math.sin(a) * reach * t * 0.8, 0]);
      }
      break;
    }
    case 'crossette': {
      const side = Math.ceil(Math.sqrt(n));
      for (let i = 0; i < n; i++) {
        const gx = i % side;
        const gy = Math.floor(i / side);
        out.push([-0.75 + (1.5 * gx) / Math.max(1, side - 1), -0.75 + (1.5 * gy) / Math.max(1, side - 1), 0]);
      }
      break;
    }
    case 'multibreak': {
      const per = Math.floor(n / 3);
      fib(per, -0.5, 0.35, 0, 0.42);
      fib(per, 0.5, 0.35, 0, 0.42);
      fib(n - 2 * per, 0, -0.45, 0, 0.42);
      break;
    }
  }
  return out;
}

/** Contiguous zone index for star i of n (colors split the pattern in groups). */
export function zoneOf(i: number, n: number, zones: number): number {
  return Math.min(zones - 1, Math.floor((i * zones) / Math.max(1, n)));
}

export function defaultSpec(id: number, caliber: Caliber = 6): ShellSpec {
  return {
    id,
    name: 'SHELL ' + id,
    caliber,
    powderG: Math.round((POWDER_BAND[caliber][0] + POWDER_BAND[caliber][1]) / 2),
    fuseColor: 'yellow',
    fuseFt: 0.25,
    pattern: 'peony',
    zoneColors: ['#ff2a1a'],
    burstCharge: false,
    hasClay: false,
  };
}

export interface PropSpec {
  id: number;
  kind: 'rack' | 'stake' | 'lantern';
  caliber: Caliber; // rack tube caliber; the caliber a stake is cupped for
  x: number;
  z: number;
  shellIds: number[]; // seated shells (rack: up to 3, stake: 1, lantern: 0)
}

export interface DayState {
  phase: 'bench' | 'field' | 'show';
  shells: ShellSpec[]; // the ready shelf
  props: PropSpec[]; // racks & stakes standing in the field
  chain: FuseLink[]; // visco fuse cuts between props (lantern id 0)
  nextId: number;
  nextPropId: number;
}

/** Shells currently seated in some prop (the un-placeable ones). */
export function seatedIds(state: DayState): Set<number> {
  const s = new Set<number>();
  for (const p of state.props) for (const id of p.shellIds) s.add(id);
  return s;
}

// -- fuse chain: the show's "program" ----------------------------------------------------

/** One cut of visco fuse between two props (or the lantern, id 0). */
export interface FuseLink {
  from: number;
  to: number;
  color: FuseColor;
  ft: number; // cut length, feet
}

/** Burn time of a link in seconds. */
export function linkSeconds(l: FuseLink): number {
  return FUSE_RATE_S_PER_FT[l.color] * l.ft;
}

export interface ChainPlan {
  /** prop id -> time its fuse is lit (s); absent = unlit. */
  ignite: Map<number, number>;
  /** prop id -> time its seated shells burst (s). */
  burst: Map<number, number>;
  /** lit props in ignition order. */
  order: number[];
  /** gaps between consecutive bursts; < 0.7 s reads as crowded. */
  gaps: number[];
  total: number;
}

/**
 * Chain-fusing solve: flame leaves the lantern at t=0 and walks the links; a prop
 * lights when flame arrives; its seated shells burst one shell-fuse later.
 * Iterative relaxation (chains are tiny and linear) keeps this honest without
 * pretending the graph is always a path.
 */
export function solveChain(props: PropSpec[], chain: FuseLink[], shells: ShellSpec[]): ChainPlan {
  const ignite = new Map<number, number>();
  const burst = new Map<number, number>();
  for (const p of props) if (p.kind === 'lantern') ignite.set(p.id, 0);
  for (let pass = 0; pass < props.length + 2; pass++) {
    for (const l of chain) {
      const t0 = ignite.get(l.from);
      if (t0 === undefined) continue;
      const t1 = t0 + linkSeconds(l);
      const cur = ignite.get(l.to);
      if (cur === undefined || t1 < cur) ignite.set(l.to, t1);
    }
  }
  const order = props
    .filter((p) => ignite.has(p.id))
    .sort((a, b) => (ignite.get(a.id) ?? 0) - (ignite.get(b.id) ?? 0))
    .map((p) => p.id);
  for (const id of order) {
    const p = props.find((q) => q.id === id);
    if (!p) continue;
    const t = ignite.get(id) ?? 0;
    let last = t;
    for (const sid of p.shellIds) {
      const s = shells.find((sh) => sh.id === sid);
      if (!s) continue;
      last = Math.max(last, t + fuseSeconds(s.fuseColor, s.fuseFt));
      burst.set(sid, t + fuseSeconds(s.fuseColor, s.fuseFt));
    }
    burst.set(id, last);
  }
  const gaps: number[] = [];
  const shellOrder = order.filter((id) => {
    const p = props.find((q) => q.id === id);
    return p !== undefined && p.kind !== 'lantern';
  });
  for (let i = 1; i < shellOrder.length; i++) {
    gaps.push((burst.get(shellOrder[i] ?? -1) ?? 0) - (burst.get(shellOrder[i - 1] ?? -1) ?? 0));
  }
  const total = order.length === 0 ? 0 : (burst.get(order[order.length - 1] ?? -1) ?? 0) + 2;
  return { ignite, burst, order, gaps, total };
}

/** Even out: re-cut segments so consecutive bursts sit `gap` seconds apart. */
export function evenOutChain(props: PropSpec[], chain: FuseLink[], shells: ShellSpec[], gap = 1.6): FuseLink[] {
  const plan = solveChain(props, chain, shells);
  return chain.map((l) => {
    const fromProp = props.find((p) => p.id === l.from);
    if (fromProp?.kind === 'lantern') return l; // the lantern's own cut sets t0; leave it alone
    const idx = plan.order.indexOf(l.to);
    if (idx <= 0) return l;
    const prev = plan.order[idx - 1] ?? -1;
    const sfPrev = shellFuseOf(props, chain, shells, prev);
    const sfCur = shellFuseOf(props, chain, shells, l.to);
    const secs = Math.max(0.3, gap + sfPrev - sfCur);
    return { ...l, ft: Math.max(0.05, secs / FUSE_RATE_S_PER_FT[l.color]) };
  });
}

/** Build the finale: squeeze the tail so the cadence accelerates into a crescendo. */
export function finaleChain(props: PropSpec[], chain: FuseLink[], shells: ShellSpec[]): FuseLink[] {
  const plan = solveChain(props, chain, shells);
  const n = Math.max(1, plan.order.length - 1);
  return chain.map((l) => {
    const fromProp = props.find((p) => p.id === l.from);
    if (fromProp?.kind === 'lantern') return l;
    const idx = plan.order.indexOf(l.to);
    if (idx <= 0) return l;
    const f = Math.max(0.35, 1 - 0.55 * ((idx - 1) / n));
    const secs = Math.max(0.35, linkSeconds(l) * f);
    return { ...l, ft: Math.max(0.05, secs / FUSE_RATE_S_PER_FT[l.color]) };
  });
}

/** Dominant shell fuse time of a prop (its rhythm slot), 0 when empty. */
function shellFuseOf(props: PropSpec[], chain: FuseLink[], shells: ShellSpec[], propId: number): number {
  const p = props.find((q) => q.id === propId);
  if (!p || p.shellIds.length === 0) return 0;
  const s = shells.find((sh) => sh.id === p.shellIds[0]);
  return s ? fuseSeconds(s.fuseColor, s.fuseFt) : 0;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Human warnings for a spec — words, never blockers (idiot-proof: visible, survivable). */
export function specTags(s: ShellSpec): string[] {
  const tags: string[] = [];
  const [lo, hi] = POWDER_BAND[s.caliber];
  if (!s.hasClay) tags.push('NO CLAY BASE');
  if (s.powderG < lo) tags.push('WILL BURST LOW');
  else if (s.powderG > hi) tags.push('WILL BURST HIGH & WIDE');
  const tFuse = fuseSeconds(s.fuseColor, s.fuseFt);
  const tApex = flight(apexMeters(s.caliber, s.powderG)).tApex;
  if (tFuse < tApex * 0.55) tags.push('FUSE SHORT — BURSTS IN MORTAR');
  else if (tFuse > tApex * 1.6) tags.push('FUSE LONG — BURSTS ON THE WAY DOWN');
  if (!s.burstCharge) tags.push('NO BURST CHARGE');
  return tags;
}