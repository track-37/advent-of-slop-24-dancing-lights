// Day 24 — the chrome: day-21 skeuomorphic tokens (brushed steel, brass, leather, wood, LCD,
// letterpress, glass) over the canvas. DOM, not WebGL: 44px targets, top light source only.
import {
  FUSE_LABEL,
  METAL_JARS,
  PATTERNS,
  POWDER_BAND,
  fuseSeconds,
  linkSeconds,
  specTags,
  type Caliber,
  type ChainPlan,
  type FuseColor,
  type FuseLink,
  type PatternId,
  type PropSpec,
  type ShellSpec,
} from './state';

export interface UiHooks {
  onCaliber(c: Caliber): void;
  onPowder(g: number): void;
  onFuse(color: FuseColor, ft: number): void;
  onPattern(p: PatternId): void;
  onCharge(on: boolean): void;
  onClay(on: boolean): void;
  onJar(zone: number, color: string): void;
  onShelve(name: string): void;
  onUndo(): void;
  onStrip(): void;
  onField(): void;
}

export interface UiHandle {
  root: HTMLElement;
  sync(spec: ShellSpec): void;
  setPhaseLabel(text: string): void;
}

const CSS = `
:root{
  --font-ui:"Helvetica Neue",Helvetica,Arial,sans-serif;
  --font-readout:"Menlo","Monaco","Courier New",monospace;
  --steel-0:#f4f6f8; --steel-1:#dfe3e7; --steel-2:#c9ced4; --steel-3:#b8bec5;
  --steel-edge:#8a9096; --steel-ink:#33383d;
  --grad-steel:linear-gradient(180deg,var(--steel-0) 0%,var(--steel-1) 42%,var(--steel-2) 58%,var(--steel-3) 100%);
  --tex-brush:repeating-linear-gradient(180deg,rgba(255,255,255,.07) 0 1px,rgba(0,0,0,.045) 1px 2px,transparent 2px 3px);
  --grad-brass:linear-gradient(180deg,#f2dc94 0%,#d9b45e 45%,#b98f3e 55%,#dcb96a 100%);
  --brass-edge:#7a5f26; --brass-ink:#57431a;
  --grad-leather:radial-gradient(130% 130% at 30% 18%,#7a5232 0%,#5f3f26 55%,#46301d 100%);
  --leather-edge:#2e2013; --stitch:#e7dabc;
  --grad-wood:linear-gradient(180deg,#5a4128 0%,#4a3520 50%,#3c2a18 100%);
  --tex-wood:repeating-linear-gradient(92deg,rgba(0,0,0,.14) 0 2px,transparent 2px 6px,rgba(255,255,255,.045) 6px 7px,transparent 7px 13px);
  --tex-noise:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.05'/%3E%3C/svg%3E");
  --shadow-raise:0 1px 2px rgba(0,0,0,.25),0 4px 10px rgba(0,0,0,.18),inset 0 1px 0 rgba(255,255,255,.8),inset 0 -2px 3px rgba(0,0,0,.12);
  --shadow-press:inset 0 2px 5px rgba(0,0,0,.28),inset 0 1px 1px rgba(0,0,0,.22);
  --lp-on-light:0 1px 0 rgba(255,255,255,.65);
  --lp-on-dark:0 1px 1px rgba(0,0,0,.5);
}
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%;overflow:hidden;background:#171310}
#app{position:fixed;inset:0}
#app canvas{display:block;width:100%;height:100%;touch-action:none}
#chrome{position:fixed;inset:0;pointer-events:none;font-family:var(--font-ui)}
#chrome>*{pointer-events:auto}
/* top steel toolbar; right padding reserves the advent-badge corner */
#toolbar{position:absolute;top:0;left:0;right:0;height:52px;display:flex;align-items:center;gap:10px;
  padding:0 370px 0 12px;background:var(--tex-brush),var(--tex-noise),var(--grad-steel);
  border-bottom:1px solid var(--steel-edge);box-shadow:0 2px 8px rgba(0,0,0,.45)}
.plate-brass{background:var(--tex-brush),var(--grad-brass);border:1px solid var(--brass-edge);border-radius:4px;
  box-shadow:inset 0 1px 0 rgba(255,240,200,.7),0 1px 3px rgba(0,0,0,.4);color:var(--brass-ink);
  text-shadow:0 1px 0 rgba(255,240,200,.55);font:700 13px/1 var(--font-ui);letter-spacing:.08em;
  text-transform:uppercase;padding:7px 12px;white-space:nowrap}
#phase{color:var(--steel-ink);text-shadow:var(--lp-on-light);font:600 11px/1 var(--font-ui);
  letter-spacing:.06em;text-transform:uppercase}
/* leather inspector, right column */
#inspector{position:absolute;top:64px;right:12px;width:272px;border-radius:10px;overflow:hidden;
  background:var(--tex-noise),var(--grad-steel);border:1px solid var(--steel-edge);
  box-shadow:0 2px 8px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.12)}
#inspector header{position:relative;background:var(--tex-noise),var(--grad-leather);padding:10px 12px;
  border-bottom:1px solid var(--leather-edge);color:#f3e9d2;text-shadow:var(--lp-on-dark);
  font:700 12px/1 var(--font-ui);letter-spacing:.08em;text-transform:uppercase}
#inspector header::after{content:"";position:absolute;inset:5px;pointer-events:none;
  border:2px dashed var(--stitch);border-radius:6px;opacity:.9}
#inspector .body{padding:10px 12px 12px;display:flex;flex-direction:column;gap:10px}
.row label{display:block;color:#6f767d;font:600 10px/1 var(--font-ui);letter-spacing:.08em;
  text-transform:uppercase;text-shadow:var(--lp-on-light);margin-bottom:5px}
.seg{display:flex;border-radius:8px;overflow:hidden;border:1px solid var(--steel-edge);
  box-shadow:inset 0 1px 3px rgba(0,0,0,.25)}
.seg button{flex:1;min-height:44px;border:none;background:var(--grad-steel);color:var(--steel-ink);
  font:600 12px/1 var(--font-ui);text-shadow:var(--lp-on-light);cursor:pointer}
.seg button+button{border-left:1px solid var(--steel-edge)}
.seg button[aria-pressed="true"]{background:linear-gradient(180deg,#aeb4bb,#c6ccd2);box-shadow:var(--shadow-press)}
input[type=range]{width:100%;height:26px;-webkit-appearance:none;appearance:none;background:transparent;cursor:pointer}
input[type=range]::-webkit-slider-runnable-track{height:10px;border-radius:5px;
  background:linear-gradient(180deg,#9aa0a7,#c3c8cd);box-shadow:inset 0 1px 3px rgba(0,0,0,.5),inset 0 -1px 0 rgba(255,255,255,.4)}
input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:24px;height:24px;margin-top:-7px;border-radius:50%;
  background:radial-gradient(circle at 32% 26%,#fdfdfd,#d3d8dd 55%,#98a0a8);border:1px solid #6f767d;
  box-shadow:0 2px 4px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.85)}
input[type=range]::-moz-range-track{height:10px;border-radius:5px;background:#b8bec5}
input[type=range]::-moz-range-thumb{width:24px;height:24px;border-radius:50%;background:#d3d8dd;border:1px solid #6f767d}
.lcdrow{display:flex;align-items:center;gap:8px}
.lcd{background:linear-gradient(180deg,#1a1e18,#242a20);border:1px solid #0c0e0a;border-radius:4px;
  box-shadow:inset 0 2px 6px rgba(0,0,0,.8),inset 0 -1px 0 rgba(255,255,255,.06);color:#9fe870;
  text-shadow:0 0 6px rgba(120,255,120,.5);font:700 13px/1 var(--font-readout);padding:5px 8px;min-width:74px;text-align:right}
.note{color:#6f767d;font:400 10px/1.3 var(--font-ui);text-shadow:var(--lp-on-light)}
#tags{display:flex;flex-direction:column;gap:4px}
.tag{border-radius:4px;padding:5px 8px;font:700 10px/1.2 var(--font-ui);letter-spacing:.05em;
  background:linear-gradient(180deg,#f29a8e,#d95a4a);border:1px solid #8e2a20;color:#fff;text-shadow:var(--lp-on-dark)}
.tag.ok{background:linear-gradient(180deg,#82d254,#4f9e33);border-color:#2c6a1a}
.btn-steel{min-height:44px;border:1px solid var(--steel-edge);border-radius:8px;background:var(--tex-brush),var(--tex-noise),var(--grad-steel);
  color:var(--steel-ink);text-shadow:var(--lp-on-light);font:600 11px/1 var(--font-ui);letter-spacing:.05em;
  text-transform:uppercase;cursor:pointer;box-shadow:var(--shadow-raise)}
.btn-steel:active{transform:translateY(1px);box-shadow:var(--shadow-press)}
select{width:100%;min-height:44px;border:1px solid var(--steel-edge);border-radius:8px;background:#dfe3e7;
  color:var(--steel-ink);font:600 12px/1 var(--font-ui);padding:0 8px}
/* bottom wood tool strip */
#tools{position:absolute;left:0;right:0;bottom:0;height:76px;display:flex;align-items:center;gap:8px;
  padding:0 12px;background:var(--tex-wood),var(--tex-noise),var(--grad-wood);
  border-top:1px solid #241a10;box-shadow:inset 0 1px 0 rgba(255,255,255,.18),0 -2px 8px rgba(0,0,0,.4);
  overflow-x:auto}
.tile{flex:0 0 auto;width:64px;height:64px;border-radius:10px;border:1px solid var(--steel-edge);
  background:var(--tex-brush),var(--grad-steel);box-shadow:var(--shadow-raise);display:flex;flex-direction:column;
  align-items:center;justify-content:center;gap:4px;color:var(--steel-ink);text-shadow:var(--lp-on-light);
  font:600 9px/1 var(--font-ui);letter-spacing:.06em;text-transform:uppercase;cursor:pointer}
.tile:hover{filter:brightness(1.06)}
.tile:active{box-shadow:var(--shadow-press)}
.tileflash{outline:2px solid #f2dc94;outline-offset:2px}
.tile .glyph{font-size:20px;line-height:1}
/* mobile: inspector becomes a bottom sheet above the tool strip */
@media (max-width:760px){
  /* phones: the badge owns the top corner — nav becomes a floating column under it */
  #toolbar{top:56px;right:8px;left:auto;height:auto;flex-direction:column;align-items:flex-end;gap:6px;
    background:transparent;border:none;box-shadow:none;padding:0}
  #toolbar .plate-brass{display:none}
  #toolbar #phase{display:none}
  #inspector{top:auto;bottom:84px;right:8px;left:8px;width:auto;max-height:44vh;overflow-y:auto}
  #tools{height:76px}
}
`;

function el<T extends HTMLElement>(tag: string, cls?: string): T {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  return n as T;
}

export function buildUi(hooks: UiHooks): UiHandle {
  const style = el('style');
  style.textContent = CSS;
  document.head.append(style);
  const root = el('div');
  root.id = 'chrome';

  // toolbar
  const toolbar = el('div');
  toolbar.id = 'toolbar';
  const plate = el('div', 'plate-brass');
  plate.textContent = 'Dancing lights';
  const phase = el('span');
  phase.id = 'phase';
  phase.textContent = 'Workbench · garage';
  const toField = el<HTMLButtonElement>('button', 'btn-steel');
  toField.type = 'button';
  toField.textContent = 'To the field →';
  toField.style.cssText = 'margin-left:auto;flex:0 0 auto;padding:0 14px';
  toField.addEventListener('click', () => hooks.onField());
  toolbar.append(plate, phase, toField);

  // inspector
  const insp = el('div');
  insp.id = 'inspector';
  const head = el('header');
  head.textContent = 'Shell spec';
  const body = el('div', 'body');

  const rCal = el('div', 'row');
  const lCal = el('label');
  lCal.textContent = 'Caliber';
  const segCal = el('div', 'seg');
  const calBtns: Record<string, HTMLButtonElement> = {};
  for (const c of [2, 4, 6] as const) {
    const b = el<HTMLButtonElement>('button');
    b.type = 'button';
    b.textContent = c + '"';
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => hooks.onCaliber(c));
    calBtns[String(c)] = b;
    segCal.append(b);
  }
  rCal.append(lCal, segCal);

  const rPow = el('div', 'row');
  const lPow = el('label');
  lPow.textContent = 'Lift powder';
  const powRow = el('div', 'lcdrow');
  const powSlider = el<HTMLInputElement>('input');
  powSlider.type = 'range';
  powSlider.min = '0';
  powSlider.max = '600';
  powSlider.step = '5';
  const powLcd = el('div', 'lcd');
  powSlider.addEventListener('input', () => hooks.onPowder(Number(powSlider.value)));
  powRow.append(powSlider, powLcd);
  const powNote = el('div', 'note');
  rPow.append(lPow, powRow, powNote);

  const rFuse = el('div', 'row');
  const lFuse = el('label');
  lFuse.textContent = 'Delay fuse';
  const segFuse = el('div', 'seg');
  const fuseBtns: Record<string, HTMLButtonElement> = {};
  for (const c of ['green', 'yellow', 'pink'] as const) {
    const b = el<HTMLButtonElement>('button');
    b.type = 'button';
    b.textContent = c === 'green' ? 'GRN' : c === 'yellow' ? 'YEL' : 'PNK';
    b.title = FUSE_LABEL[c];
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => {
      fuseColor = c;
      hooks.onFuse(c, fuseFt);
    });
    fuseBtns[c] = b;
    segFuse.append(b);
  }
  const fuseRow = el('div', 'lcdrow');
  const fuseSlider = el<HTMLInputElement>('input');
  fuseSlider.type = 'range';
  fuseSlider.min = '0.08';
  fuseSlider.max = '1.5';
  fuseSlider.step = '0.02';
  const fuseLcd = el('div', 'lcd');
  let fuseFt = 0.25;
  fuseSlider.addEventListener('input', () => {
    fuseFt = Number(fuseSlider.value);
    hooks.onFuse(fuseColor, fuseFt);
  });
  fuseRow.append(fuseSlider, fuseLcd);
  const fuseNote = el('div', 'note');
  rFuse.append(lFuse, segFuse, fuseRow, fuseNote);

  const rPat = el('div', 'row');
  const lPat = el('label');
  lPat.textContent = 'Star pattern';
  const patSel = el<HTMLSelectElement>('select');
  for (const p of Object.keys(PATTERNS) as PatternId[]) {
    const o = el<HTMLOptionElement>('option');
    o.value = p;
    o.textContent = PATTERNS[p].label;
    patSel.append(o);
  }
  patSel.addEventListener('change', () => hooks.onPattern(patSel.value as PatternId));
  rPat.append(lPat, patSel);

  // finishing: the two powders that decide whether the show sings or thuds
  const rFin = el('div', 'row');
  const lFin = el('label');
  lFin.textContent = 'Finishing';
  const finSeg = el('div', 'seg');
  const chargeBtn = el<HTMLButtonElement>('button');
  chargeBtn.type = 'button';
  chargeBtn.textContent = 'Bursting charge';
  chargeBtn.title = 'The flash powder heart at the star line — without it the shell is a dud';
  chargeBtn.setAttribute('aria-pressed', 'false');
  chargeBtn.addEventListener('click', () => {
    chargeOn = !chargeOn;
    hooks.onCharge(chargeOn);
  });
  const clayBtn = el<HTMLButtonElement>('button');
  clayBtn.type = 'button';
  clayBtn.textContent = 'Clay base';
  clayBtn.title = 'Holds the burst pressure in — without it the break is weak and low';
  clayBtn.setAttribute('aria-pressed', 'false');
  clayBtn.addEventListener('click', () => {
    clayOn = !clayOn;
    hooks.onClay(clayOn);
  });
  finSeg.append(chargeBtn, clayBtn);
  const finNote = el('div', 'note');
  finNote.textContent = 'no charge = dud · no clay = weak break';
  rFin.append(lFin, finSeg, finNote);

  // star zones + metal jars: pick a zone, then a jar tints it (colors per zone)
  const rZone = el('div', 'row');
  const lZone = el('label');
  lZone.textContent = 'Star zones · metal jars';
  const zoneSeg = el('div', 'seg');
  const jarGrid = el('div');
  jarGrid.style.cssText = 'display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:6px';
  const jarBtns: HTMLButtonElement[] = [];
  for (const jar of METAL_JARS) {
    const b = el<HTMLButtonElement>('button');
    b.type = 'button';
    b.title = jar.label + ' — ' + jar.note;
    b.style.cssText =
      'min-height:44px;border:1px solid var(--steel-edge);border-radius:8px;background:' +
      jar.color +
      ';box-shadow:var(--shadow-raise);cursor:pointer';
    b.addEventListener('click', () => hooks.onJar(selectedZone, jar.color));
    jarBtns.push(b);
    jarGrid.append(b);
  }
  rZone.append(lZone, zoneSeg, jarGrid);

  // name + wrap & shelve
  const rName = el('div', 'row');
  const lName = el('label');
  lName.textContent = 'Name this shell';
  const nameInput = el<HTMLInputElement>('input');
  nameInput.type = 'text';
  nameInput.placeholder = 'e.g. Ruby Ring';
  nameInput.style.cssText =
    'width:100%;min-height:44px;border:1px solid var(--steel-edge);border-radius:8px;background:#dfe3e7;color:var(--steel-ink);font:600 12px/1 var(--font-ui);padding:0 10px';
  rName.append(lName, nameInput);

  const rTags = el('div', 'row');
  const lTags = el('label');
  lTags.textContent = 'Bench tags';
  const tags = el('div');
  tags.id = 'tags';
  rTags.append(lTags, tags);

  const btnRow = el('div');
  btnRow.style.cssText = 'display:flex;gap:8px';
  const undo = el<HTMLButtonElement>('button', 'btn-steel');
  undo.type = 'button';
  undo.textContent = 'Undo';
  undo.style.cssText = 'flex:1';
  undo.addEventListener('click', () => hooks.onUndo());
  const shelve = el<HTMLButtonElement>('button', 'btn-steel');
  shelve.type = 'button';
  shelve.textContent = 'Wrap & shelve';
  shelve.style.cssText = 'flex:1.4';
  shelve.addEventListener('click', () => hooks.onShelve(nameInput.value.trim() || 'SHELL'));
  const strip = el<HTMLButtonElement>('button', 'btn-steel');
  strip.type = 'button';
  strip.textContent = 'Strip shell (reset)';
  strip.style.cssText = 'flex:1';
  strip.addEventListener('click', () => hooks.onStrip());
  btnRow.append(undo, shelve, strip);

  body.append(rCal, rPow, rFuse, rPat, rFin, rZone, rName, rTags, btnRow);
  insp.append(head, body);

  // wood tool strip: every tile is a shortcut to a real control (or an action).
  // Dead set-dressing that looks clickable is a lie the UI tells.
  const tools = el('div');
  tools.id = 'tools';
  const tiles: Array<[string, string, HTMLElement | null, string]> = [
    ['SCOOP', '⛏', rPow, 'scoop — weigh the lift powder'],
    ['SCALE', '⚖', rTags, 'scale — the bench verdict on this shell'],
    ['SPOOLS', '〰', rFuse, 'spools — cut the delay fuse'],
    ['STARS', '✦', rPat, 'stars — pick the break pattern'],
    ['BURST', '💥', rFin, 'burst — bursting charge and clay base'],
    ['WRAP', '📦', null, 'wrap — wrap and shelve this shell'],
  ];
  for (const [label, glyph, target, hint] of tiles) {
    const t = el('div', 'tile');
    t.title = hint;
    t.setAttribute('role', 'button');
    t.tabIndex = 0;
    const fire = (): void => {
      if (target === null) {
        hooks.onShelve(nameInput.value.trim() || 'SHELL');
        return;
      }
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      t.classList.add('tileflash');
      window.setTimeout(() => t.classList.remove('tileflash'), 900);
    };
    t.addEventListener('click', fire);
    t.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fire();
      }
    });
    const g = el('div', 'glyph');
    g.textContent = glyph;
    const s = el('span');
    s.textContent = label;
    t.append(g, s);
    tools.append(t);
  }

  root.append(toolbar, insp, tools);
  document.body.append(root);

  let fuseColor: FuseColor = 'yellow';
  let selectedZone = 0;
  let chargeOn = false;
  let clayOn = false;
  let lastSpec: ShellSpec | null = null;

  /** Zone chips + jar outlines; re-run when the pattern or selection changes. */
  function renderZones(spec: ShellSpec): void {
    const zones = PATTERNS[spec.pattern].zones;
    if (selectedZone >= zones) selectedZone = 0;
    zoneSeg.textContent = '';
    zoneSeg.style.display = zones > 1 ? 'flex' : 'none';
    for (let z = 0; z < zones; z++) {
      const b = el<HTMLButtonElement>('button');
      b.type = 'button';
      b.textContent = 'Z' + (z + 1);
      b.setAttribute('aria-pressed', String(z === selectedZone));
      b.addEventListener('click', () => {
        selectedZone = z;
        if (lastSpec !== null) renderZones(lastSpec);
      });
      zoneSeg.append(b);
    }
    const cur = spec.zoneColors[selectedZone] ?? '';
    jarBtns.forEach((b, i) => {
      b.style.outline = METAL_JARS[i]?.color === cur ? '3px solid #33383d' : 'none';
    });
  }

  function sync(spec: ShellSpec): void {
    lastSpec = spec;
    fuseColor = spec.fuseColor;
    for (const [k, b] of Object.entries(calBtns)) b.setAttribute('aria-pressed', String(Number(k) === spec.caliber));
    const [lo, hi] = POWDER_BAND[spec.caliber];
    powSlider.min = String(Math.max(0, lo - 40));
    powSlider.max = String(hi + 80);
    powSlider.value = String(spec.powderG);
    powLcd.textContent = spec.powderG + ' g';
    powNote.textContent = `safe band ${lo}–${hi} g`;
    for (const [k, b] of Object.entries(fuseBtns)) b.setAttribute('aria-pressed', String(k === spec.fuseColor));
    fuseSlider.value = String(spec.fuseFt);
    fuseLcd.textContent = fuseSeconds(spec.fuseColor, spec.fuseFt).toFixed(1) + ' s';
    fuseNote.textContent = FUSE_LABEL[spec.fuseColor];
    patSel.value = spec.pattern;
    chargeOn = spec.burstCharge;
    clayOn = spec.hasClay;
    chargeBtn.setAttribute('aria-pressed', String(chargeOn));
    clayBtn.setAttribute('aria-pressed', String(clayOn));
    renderZones(spec);
    tags.textContent = '';
    const t = specTags(spec);
    if (t.length === 0) {
      const ok = el('div', 'tag ok');
      ok.textContent = 'READY FOR THE FIELD';
      tags.append(ok);
    } else {
      for (const line of t) {
        const d = el('div', 'tag');
        d.textContent = line;
        tags.append(d);
      }
    }
  }

  function setPhaseLabel(text: string): void {
    phase.textContent = text;
  }

  return { root, sync, setPhaseLabel };
}

// -- field chrome ------------------------------------------------------------------------

export type FieldTool =
  | { kind: 'rack'; caliber: Caliber }
  | { kind: 'stake' }
  | { kind: 'lantern' }
  | { kind: 'shell'; shellId: number }
  | { kind: 'wire'; from: number };

export interface FieldUiHooks {
  onBench(): void;
  onTool(t: FieldTool | null): void;
  onUnseat(): void;
  onPull(): void;
  onGo(): void;
  onWire(from: number): void;
  onSegColor(color: FuseColor): void;
  onSegFt(ft: number): void;
  onSegCut(): void;
  onEvenOut(): void;
  onFinale(): void;
  onCopyLink(): void;
  onBar(propId: number): void;
}

export interface FieldView {
  shelves: ShellSpec[];
  props: PropSpec[];
  seated: Set<number>;
  selected: PropSpec | null;
  armed: FieldTool | null;
  plan: ChainPlan;
  chain: FuseLink[];
  selectedLink: number | null;
}

export interface FieldUiHandle {
  root: HTMLElement;
  sync(view: FieldView): void;
  toast(msg: string): void;
  setGoEnabled(on: boolean): void;
}

const FIELD_CSS = `
#fieldchrome{position:fixed;inset:0;pointer-events:none;font-family:var(--font-ui)}
#fieldchrome>*{pointer-events:auto}
#ftoolbar{position:absolute;top:0;left:0;right:0;height:52px;display:flex;align-items:center;gap:10px;
  padding:0 370px 0 12px;background:var(--tex-brush),var(--tex-noise),var(--grad-steel);
  border-bottom:1px solid var(--steel-edge);box-shadow:0 2px 8px rgba(0,0,0,.45)}
#ftray{position:absolute;left:0;right:0;bottom:0;min-height:76px;display:flex;align-items:center;gap:8px;
  padding:8px 12px;background:linear-gradient(180deg,#4a5057,#33383e 45%,#24272c);
  border-top:1px solid #14161a;box-shadow:inset 0 1px 0 rgba(255,255,255,.12),0 -2px 8px rgba(0,0,0,.5);
  overflow-x:auto}
.chip{flex:0 0 auto;min-height:44px;border:1px solid var(--steel-edge);border-radius:10px;
  background:var(--tex-brush),var(--grad-steel);box-shadow:var(--shadow-raise);color:var(--steel-ink);
  text-shadow:var(--lp-on-light);font:600 10px/1.1 var(--font-ui);letter-spacing:.04em;text-transform:uppercase;
  display:flex;align-items:center;gap:6px;padding:0 10px;cursor:pointer}
.chip[aria-pressed="true"]{background:linear-gradient(180deg,#aeb4bb,#c6ccd2);box-shadow:var(--shadow-press)}
.chip .dot{width:12px;height:12px;border-radius:50%;border:1px solid rgba(0,0,0,.4);flex:0 0 auto}
.chip .sep{width:1px;align-self:stretch;background:rgba(0,0,0,.25);margin:0 2px}
#fsel{position:absolute;right:12px;bottom:92px;width:230px;border-radius:10px;overflow:hidden;
  background:var(--tex-noise),var(--grad-steel);border:1px solid var(--steel-edge);box-shadow:0 2px 8px rgba(0,0,0,.45)}
#fsel header{position:relative;background:var(--tex-noise),var(--grad-leather);padding:8px 10px;
  border-bottom:1px solid var(--leather-edge);color:#f3e9d2;text-shadow:var(--lp-on-dark);
  font:700 11px/1 var(--font-ui);letter-spacing:.08em;text-transform:uppercase}
#fsel header::after{content:"";position:absolute;inset:4px;pointer-events:none;border:2px dashed var(--stitch);border-radius:6px;opacity:.9}
#fsel .body{padding:8px 10px;display:flex;gap:8px}
#fsel .body button{flex:1}
#ftoast{position:absolute;top:64px;left:50%;transform:translateX(-50%);max-width:80vw;
  background:linear-gradient(180deg,#1a1e18,#242a20);border:1px solid #0c0e0a;border-radius:8px;
  box-shadow:inset 0 2px 6px rgba(0,0,0,.8);color:#9fe870;text-shadow:0 0 6px rgba(120,255,120,.5);
  font:700 12px/1.3 var(--font-readout);padding:8px 14px;opacity:0;transition:opacity .25s;pointer-events:none!important}
#ftoast.show{opacity:1}
#ftime{position:absolute;left:0;right:0;bottom:76px;height:52px;display:flex;align-items:center;gap:8px;
  padding:0 12px;background:var(--tex-wood),var(--tex-noise),var(--grad-wood);
  border-top:1px solid #241a10;box-shadow:inset 0 1px 0 rgba(255,255,255,.15),0 -2px 8px rgba(0,0,0,.4)}
#fbars{position:relative;flex:1;height:26px;border-radius:6px;
  background:linear-gradient(180deg,#9aa0a7,#c3c8cd);box-shadow:inset 0 1px 3px rgba(0,0,0,.5)}
.fbar{position:absolute;top:3px;bottom:3px;border-radius:3px;border:1px solid rgba(0,0,0,.35)}
#fseg{position:absolute;right:12px;bottom:136px;width:250px;border-radius:10px;overflow:hidden;
  background:var(--tex-noise),var(--grad-steel);border:1px solid var(--steel-edge);box-shadow:0 2px 8px rgba(0,0,0,.45)}
#fseg header{position:relative;background:var(--tex-noise),var(--grad-leather);padding:8px 10px;
  border-bottom:1px solid var(--leather-edge);color:#f3e9d2;text-shadow:var(--lp-on-dark);
  font:700 11px/1 var(--font-ui);letter-spacing:.08em;text-transform:uppercase}
#fseg header::after{content:"";position:absolute;inset:4px;pointer-events:none;border:2px dashed var(--stitch);border-radius:6px;opacity:.9}
#fseg .body{padding:8px 10px;display:flex;flex-direction:column;gap:8px}
@media (max-width:760px){
  #fseg{bottom:136px;right:8px;left:8px;width:auto}
}
@media (max-width:760px){
  /* phones: the badge owns the top corner — nav becomes a floating column under it */
  #ftoolbar{top:56px;right:8px;left:auto;height:auto;flex-direction:column;align-items:flex-end;gap:6px;
    background:transparent;border:none;box-shadow:none;padding:0}
  #ftoolbar .plate-brass{display:none}
  #ftoolbar .fphase{display:none}
  #ftoolbar .fhint{display:none}
  #fsel{bottom:92px;right:8px;left:8px;width:auto}
}
`;

export function buildFieldUi(hooks: FieldUiHooks): FieldUiHandle {
  const style = el('style');
  style.textContent = FIELD_CSS;
  document.head.append(style);
  const root = el('div');
  root.id = 'fieldchrome';

  const toolbar = el('div');
  toolbar.id = 'ftoolbar';
  const plate = el('div', 'plate-brass');
  plate.textContent = 'Dancing lights';
  const phase = el('span');
  phase.className = 'fphase';
  phase.textContent = 'Field · dusk';
  const hint = el('div', 'note fhint');
  hint.textContent = 'drag orbit · right-drag / two-finger pan · wheel zoom';
  hint.style.cssText = 'flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
  const toBench = el<HTMLButtonElement>('button', 'btn-steel');
  toBench.type = 'button';
  toBench.textContent = '← Bench';
  toBench.style.cssText = 'margin-left:auto;flex:0 0 auto;padding:0 14px';
  toBench.addEventListener('click', () => hooks.onBench());
  const copy = el<HTMLButtonElement>('button', 'btn-steel');
  copy.type = 'button';
  copy.textContent = 'Copy link';
  copy.style.cssText = 'flex:0 0 auto;padding:0 14px';
  copy.addEventListener('click', () => hooks.onCopyLink());
  const go = el<HTMLButtonElement>('button', 'btn-steel');
  go.type = 'button';
  go.textContent = 'GO';
  go.style.cssText = 'flex:0 0 auto;padding:0 18px;opacity:.4';
  go.disabled = true;
  go.addEventListener('click', () => hooks.onGo());
  toolbar.append(plate, phase, hint, toBench, copy, go);

  // timeline strip: one bar per lit shell, gaps = the fuse chain's rhythm
  const time = el('div');
  time.id = 'ftime';
  const timeLcd = el('div', 'lcd');
  const timeBars = el('div');
  timeBars.id = 'fbars';
  const evenBtn = el<HTMLButtonElement>('button', 'chip');
  evenBtn.type = 'button';
  evenBtn.textContent = 'Even out';
  evenBtn.addEventListener('click', () => hooks.onEvenOut());
  const finBtn = el<HTMLButtonElement>('button', 'chip');
  finBtn.type = 'button';
  finBtn.textContent = 'Finale';
  finBtn.addEventListener('click', () => hooks.onFinale());
  time.append(timeLcd, timeBars, evenBtn, finBtn);

  const tray = el('div');
  tray.id = 'ftray';
  const sel = el('div');
  sel.id = 'fsel';
  sel.hidden = true;
  const selHead = el('header');
  const selNote = el('div', 'note');
  selNote.style.cssText = 'padding:6px 10px 0';
  const selBody = el('div', 'body');
  const wire = el<HTMLButtonElement>('button', 'btn-steel');
  wire.type = 'button';
  wire.textContent = 'Wire →';
  wire.addEventListener('click', () => {
    const id = sel.dataset.propId ?? '';
    if (id !== '') hooks.onWire(Number(id));
  });
  const unseat = el<HTMLButtonElement>('button', 'btn-steel');
  unseat.type = 'button';
  unseat.textContent = 'Unseat';
  unseat.addEventListener('click', () => hooks.onUnseat());
  const pull = el<HTMLButtonElement>('button', 'btn-steel');
  pull.type = 'button';
  pull.textContent = 'Pull prop';
  pull.addEventListener('click', () => hooks.onPull());
  selBody.append(wire, unseat, pull);
  sel.append(selHead, selNote, selBody);

  const seg = el('div');
  seg.id = 'fseg';
  seg.hidden = true;
  const segHead = el('header');
  segHead.textContent = 'Fuse segment';
  const segBody = el('div', 'body');
  segBody.style.cssText = 'flex-direction:column';
  const segSeg = el('div', 'seg');
  const segBtns: Record<string, HTMLButtonElement> = {};
  for (const c of ['green', 'yellow', 'pink'] as const) {
    const b = el<HTMLButtonElement>('button');
    b.type = 'button';
    b.textContent = c === 'green' ? 'GRN' : c === 'yellow' ? 'YEL' : 'PNK';
    b.title = FUSE_LABEL[c];
    b.addEventListener('click', () => hooks.onSegColor(c));
    segBtns[c] = b;
    segSeg.append(b);
  }
  const segRow = el('div', 'lcdrow');
  const segSlider = el<HTMLInputElement>('input');
  segSlider.type = 'range';
  segSlider.min = '0.05';
  segSlider.max = '1.5';
  segSlider.step = '0.05';
  const segLcd = el('div', 'lcd');
  segSlider.addEventListener('input', () => hooks.onSegFt(Number(segSlider.value)));
  segRow.append(segSlider, segLcd);
  const cut = el<HTMLButtonElement>('button', 'btn-steel');
  cut.type = 'button';
  cut.textContent = 'Cut link';
  cut.addEventListener('click', () => hooks.onSegCut());
  segBody.append(segSeg, segRow, cut);
  seg.append(segHead, segBody);

  const toast = el('div');
  toast.id = 'ftoast';
  root.append(toolbar, time, tray, sel, seg, toast);
  document.body.append(root);

  let toastTimer = 0;
  function toastMsg(msg: string): void {
    toast.textContent = msg;
    toast.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('show'), 2600);
  }

  function toolPressed(t: FieldTool | null, armed: FieldTool | null): boolean {
    if (t === null || armed === null) return false;
    if (t.kind === 'rack') return armed.kind === 'rack' && t.caliber === armed.caliber;
    if (t.kind === 'shell') return armed.kind === 'shell' && t.shellId === armed.shellId;
    if (t.kind === 'wire') return armed.kind === 'wire' && t.from === armed.from;
    return true;
  }

  function sync(view: FieldView): void {
    const { shelves, seated, selected, armed, plan, chain, selectedLink, props } = view;
    tray.textContent = '';
    const tools: FieldTool[] = [
      { kind: 'lantern' },
      { kind: 'rack', caliber: 2 },
      { kind: 'rack', caliber: 4 },
      { kind: 'rack', caliber: 6 },
      { kind: 'stake' },
    ];
    for (const t of tools) {
      const b = el<HTMLButtonElement>('button', 'chip');
      b.type = 'button';
      b.textContent =
        t.kind === 'lantern' ? 'Lantern' : t.kind === 'rack' ? 'Rack ' + t.caliber + '"' : 'Stake';
      b.setAttribute('aria-pressed', String(toolPressed(t, armed)));
      b.addEventListener('click', () => hooks.onTool(toolPressed(t, armed) ? null : t));
      tray.append(b);
    }
    tray.append(el('div', 'sep'));
    const free = shelves.filter((s) => !seated.has(s.id));
    const unlit = props.filter((p) => p.shellIds.length > 0 && !plan.ignite.has(p.id)).length;
    if (plan.order.length === 0) {
      const hint = el('div', 'chip');
      hint.textContent =
        shelves.length === 0 ? 'shelf empty — build a shell' : 'place the lantern, wire a shell to it, then GO';
      hint.style.cursor = 'default';
      tray.append(hint);
    }
    for (const s of free) {
      const b = el<HTMLButtonElement>('button', 'chip');
      b.type = 'button';
      const dot = el('div', 'dot');
      dot.style.background = s.zoneColors[0] ?? '#ff2a1a';
      const label = el('span');
      label.textContent = s.name + ' ' + s.caliber + '"';
      b.append(dot, label);
      b.setAttribute('aria-pressed', String(toolPressed({ kind: 'shell', shellId: s.id }, armed)));
      b.addEventListener('click', () => hooks.onTool(toolPressed({ kind: 'shell', shellId: s.id }, armed) ? null : { kind: 'shell', shellId: s.id }));
      tray.append(b);
    }
    if (unlit > 0) {
      const hint = el('div', 'chip');
      hint.textContent = unlit + ' unlit';
      hint.style.cursor = 'default';
      tray.append(hint);
    }

    // timeline
    for (const n of [...time.querySelectorAll('.chip.crow')]) n.remove();
    timeLcd.textContent = 'SHOW ' + Math.round(plan.total) + 's';
    timeBars.textContent = '';
    const maxT = Math.max(plan.total, 1);
    for (const id of plan.order) {
      const p = props.find((q) => q.id === id);
      if (!p) continue;
      const t0 = plan.ignite.get(id) ?? 0;
      for (const sid of p.shellIds) {
        const s = shelves.find((sh) => sh.id === sid);
        if (!s) continue;
        const bar = el('div', 'fbar');
        bar.style.left = ((t0 / maxT) * 100).toFixed(2) + '%';
        bar.style.width = Math.max(1.5, (fuseSeconds(s.fuseColor, s.fuseFt) / maxT) * 100).toFixed(2) + '%';
        bar.style.background = s.zoneColors[0] ?? '#ff2a1a';
        bar.style.cursor = 'pointer';
        bar.title = s.name + ' — click to edit its fuse segment';
        bar.addEventListener('click', () => hooks.onBar(id));
        timeBars.append(bar);
      }
    }
    if (plan.gaps.some((g) => g < 0.7)) {
      const crow = el('div', 'chip crow');
      crow.textContent = 'CROWDED';
      crow.style.cssText = 'background:linear-gradient(180deg,#f29a8e,#d95a4a);color:#fff;border-color:#8e2a20';
      time.append(crow);
    }

    // prop card
    sel.hidden = selected === null;
    if (selected === null) {
      sel.dataset.propId = '';
    } else {
      sel.dataset.propId = String(selected.id);
      const kindLabel = selected.kind === 'rack' ? 'Rack' : selected.kind === 'stake' ? 'Stake' : 'Lantern';
      selHead.textContent = kindLabel + ' #' + selected.id + (selected.kind === 'lantern' ? '' : ' · ' + selected.caliber + '"');
      unseat.disabled = selected.shellIds.length === 0;
      unseat.style.opacity = selected.shellIds.length === 0 ? '.4' : '1';
      // the card says what the prop is for in the chain — the lantern's role
      // was the one thing nobody could guess
      if (selected.kind === 'lantern') {
        selNote.textContent = 'Ignition — the chain lights from here. Wire → the first rack or stake.';
      } else if (!chain.some((l) => l.from === selected.id || l.to === selected.id)) {
        selNote.textContent = 'No fuse touches this prop — the chain must reach it from a lantern.';
      } else if (selected.shellIds.length === 0) {
        selNote.textContent = 'Empty holder — seat a shell from the tray below.';
      } else {
        selNote.textContent = 'Seated shells burst when the flame arrives.';
      }
    }

    // segment card
    const link = selectedLink !== null ? chain[selectedLink] : undefined;
    seg.hidden = link === undefined;
    if (link !== undefined) {
      for (const [k, b] of Object.entries(segBtns)) b.setAttribute('aria-pressed', String(k === link.color));
      segSlider.value = String(link.ft);
      segLcd.textContent = linkSeconds(link).toFixed(1) + ' s';
    }
  }

  function setGoEnabled(on: boolean): void {
    go.disabled = !on;
    go.style.opacity = on ? '1' : '.4';
  }

  return { root, sync, toast: toastMsg, setGoEnabled };
}