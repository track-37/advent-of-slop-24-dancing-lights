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
}

export const PATTERNS: Record<PatternId, PatternDef> = {
  peony: { id: 'peony', label: 'Peony', zones: 1, stars: 48, trails: false, splits: false, breaks: 1 },
  ring: { id: 'ring', label: 'Ring', zones: 1, stars: 32, trails: false, splits: false, breaks: 1 },
  smiley: { id: 'smiley', label: 'Smiley', zones: 2, stars: 40, trails: false, splits: false, breaks: 1 },
  heart: { id: 'heart', label: 'Heart', zones: 1, stars: 40, trails: false, splits: false, breaks: 1 },
  star: { id: 'star', label: 'Star', zones: 2, stars: 36, trails: false, splits: false, breaks: 1 },
  double: { id: 'double', label: 'Double ring', zones: 2, stars: 44, trails: false, splits: false, breaks: 1 },
  palm: { id: 'palm', label: 'Palm', zones: 1, stars: 12, trails: true, splits: false, breaks: 1 },
  crossette: { id: 'crossette', label: 'Crossette', zones: 1, stars: 16, trails: false, splits: true, breaks: 1 },
  brocade: { id: 'brocade', label: 'Brocade crown', zones: 1, stars: 56, trails: true, splits: false, breaks: 1 },
  multibreak: { id: 'multibreak', label: 'Multibreak', zones: 2, stars: 32, trails: false, splits: false, breaks: 3 },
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

export interface DayState {
  phase: 'bench' | 'field' | 'show';
  shells: ShellSpec[]; // the ready shelf
  nextId: number;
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