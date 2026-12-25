// Day 24 — "Dancing lights": entry point. One canvas, three scene states (bench / field /
// show); round 3 ships bench + field. rAF wrapped in try/catch (workspace day-14 lesson).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildBench, type BenchHandle } from './bench';
import { buildField, type FieldHandle } from './field';
import { startShow, type ShowHandle } from './show';
import { wakeAudio } from './audio';
import { buildUi, buildFieldUi, type FieldTool, type UiHandle } from './ui';
import {
  defaultSpec,
  evenOutChain,
  finaleChain,
  PATTERNS,
  seatedIds,
  solveChain,
  type Caliber,
  type ChainPlan,
  type FuseColor,
  type FuseLink,
  type PatternId,
  type PropSpec,
  type ShellSpec,
} from './state';

const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');

// -- renderer ---------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
app.append(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x171310);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.25; // r187: this overrides per-material envMapIntensity
pmrem.dispose();

// -- state ------------------------------------------------------------------------------
const state = {
  phase: 'bench' as 'bench' | 'field' | 'show',
  shells: [] as ShellSpec[], // the ready shelf = the field's inventory
  props: [] as Array<{ id: number; kind: 'rack' | 'stake' | 'lantern'; caliber: Caliber; x: number; z: number; shellIds: number[] }>,
  chain: [] as FuseLink[],
  nextId: 2, // id 1 is the working shell on the bench
  nextPropId: 1,
};
let working: ShellSpec = defaultSpec(1, 6);
const undoStack: ShellSpec[] = [];
let selectedLink: number | null = null;
let editingId: number | null = null; // shelved shell id loaded for edit, or null
let show: ShowHandle | null = null;
let capTimer = 0;

// -- bench ------------------------------------------------------------------------------
restore(); // hash or localStorage wins over the blank bench
const bench: BenchHandle = buildBench(scene, renderer.domElement);
bench.apply(working);
bench.syncShelf(state.shells);

// -- field ------------------------------------------------------------------------------
const field: FieldHandle = buildField(scene, renderer.domElement);
field.syncProps(state.props, state.shells);
field.syncChain(state.props, state.chain);
field.group.visible = false;

// -- ui ---------------------------------------------------------------------------------
function applyWorking(patch: Partial<ShellSpec>, record = true): void {
  if (record) {
    undoStack.push(working);
    if (undoStack.length > 24) undoStack.shift();
  }
  working = { ...working, ...patch };
  bench.apply(working);
  ui.sync(working);
}
const ui: UiHandle = buildUi({
  onCaliber: (c: Caliber) => applyWorking({ caliber: c }),
  onPowder: (g: number) => applyWorking({ powderG: g }),
  onFuse: (color: FuseColor, ft: number) => applyWorking({ fuseColor: color, fuseFt: ft }),
  onPattern: (p: PatternId) => applyWorking({ pattern: p }),
  onCharge: (on: boolean) => applyWorking({ burstCharge: on }),
  onClay: (on: boolean) => applyWorking({ hasClay: on }),
  onJar: (zone: number, color: string) => {
    const zc = working.zoneColors.slice();
    const zones = PATTERNS[working.pattern].zones;
    while (zc.length < zones) zc.push('#ff2a1a');
    zc[zone] = color;
    applyWorking({ zoneColors: zc });
  },
  onShelve: (name: string) => shelveShell(name),
  onUndo: () => {
    const prev = undoStack.pop();
    if (prev === undefined) return;
    working = prev;
    bench.apply(working);
    ui.sync(working);
  },
  onStrip: () => {
    editingId = null;
    ui.setDeleteVisible(false);
    bench.syncShelf(state.shells, null);
    applyWorking(defaultSpec(state.nextId, working.caliber));
    state.nextId += 1;
  },
  onDelete: () => {
    if (editingId === null) return;
    state.shells = state.shells.filter((s) => s.id !== editingId);
    // unseat it anywhere it was placed: a deleted shell cannot stay in a rack
    for (const p of state.props) p.shellIds = p.shellIds.filter((id) => id !== editingId);
    editingId = null;
    working = defaultSpec(state.nextId, working.caliber);
    state.nextId += 1;
    undoStack.length = 0;
    bench.apply(working);
    ui.sync(working);
    ui.setDeleteVisible(false);
    bench.syncShelf(state.shells, null);
    syncField();
  },
  onField: () => setPhase('field'),
});
ui.sync(working);

/** Wrap the working shell: edit-in-place when it came from the shelf, else a new shell. */
function shelveShell(name: string): void {
  if (editingId !== null) {
    const i = state.shells.findIndex((s) => s.id === editingId);
    if (i >= 0) {
      state.shells[i] = { ...working, name: name || working.name || 'SHELL' };
      undoStack.length = 0;
      bench.apply(working);
      ui.sync(working);
      bench.syncShelf(state.shells, editingId);
      persist();
      return;
    }
  }
  if (state.shells.length >= 12) {
    benchToast('shelf full — twelve shells is a show');
    return;
  }
  state.shells.push({ ...working, name });
  working = defaultSpec(state.nextId, working.caliber);
  state.nextId += 1;
  editingId = null;
  undoStack.length = 0;
  bench.apply(working);
  ui.sync(working);
  ui.setDeleteVisible(false);
  bench.syncShelf(state.shells, null);
  persist();
}

/** Tap a shelved shell: load it onto the bench for edit (and delete). */
function loadShelfShell(id: number): void {
  const s = state.shells.find((q) => q.id === id);
  if (s === undefined) return;
  editingId = id;
  working = { ...s };
  undoStack.length = 0;
  bench.apply(working);
  ui.sync(working);
  ui.setDeleteVisible(true);
  bench.syncShelf(state.shells, editingId);
}

/** The bench has no toast of its own; the LCD caption doubles as one there. */
let benchToastTimer = 0;
function benchToast(msg: string): void {
  showcap.textContent = msg;
  showcap.style.display = 'block';
  window.clearTimeout(benchToastTimer);
  benchToastTimer = window.setTimeout(() => {
    showcap.style.display = 'none';
  }, 2200);
}

const fieldUi = buildFieldUi({
  onBench: () => setPhase('bench'),
  onTool: (t) => {
    armed = t;
    if (t === null || t.kind !== 'wire') field.setWire(null, null);
    refreshFieldUi();
  },
  onUnseat: () => {
    const p = state.props.find((q) => q.id === selectedProp);
    if (p) p.shellIds = [];
    syncField();
  },
  onPull: () => {
    const id = selectedProp;
    state.props = state.props.filter((q) => q.id !== id);
    state.chain = state.chain.filter((l) => l.from !== id && l.to !== id);
    selectedProp = null;
    selectedLink = null;
    field.select(null);
    field.selectLink(null);
    syncField();
  },
  onGo: () => tryGo(),
  onWire: (from: number) => {
    armed = { kind: 'wire', from };
    selectedProp = null;
    field.select(null);
    refreshFieldUi();
  },
  onBar: (propId: number) => {
    const idx = state.chain.findIndex((l) => l.to === propId);
    selectedLink = idx >= 0 ? idx : null;
    selectedProp = null;
    field.select(null);
    field.selectLink(selectedLink);
    syncField();
  },
  onSegColor: (c: FuseColor) => {
    const l = selectedLink !== null ? state.chain[selectedLink] : undefined;
    if (l === undefined) return;
    l.color = c;
    syncField();
  },
  onSegFt: (ft: number) => {
    const l = selectedLink !== null ? state.chain[selectedLink] : undefined;
    if (l === undefined) return;
    l.ft = ft;
    syncField();
  },
  onSegCut: () => {
    if (selectedLink === null) return;
    state.chain.splice(selectedLink, 1);
    selectedLink = null;
    field.selectLink(null);
    syncField();
  },
  onEvenOut: () => {
    state.chain = evenOutChain(state.props, state.chain, state.shells);
    syncField();
  },
  onFinale: () => {
    state.chain = finaleChain(state.props, state.chain, state.shells);
    syncField();
  },
  onCopyLink: () => {
    persist();
    const url = location.href;
    if (navigator.clipboard !== undefined && navigator.clipboard.writeText !== undefined) {
      navigator.clipboard
        .writeText(url)
        .then(
          () => fieldToast('show link copied'),
          () => fieldToast(url),
        );
    } else {
      fieldToast(url);
    }
  },
});

// -- phase switching ---------------------------------------------------------------------
let armed: FieldTool | null = null;
let selectedProp: number | null = null;

function setPhase(p: 'bench' | 'field' | 'show'): void {
  const prev = state.phase;
  state.phase = p;
  // every transition leaves the show, including show -> show ("run it again"):
  // dispose first or the old particle pools stay in the scene
  if (show !== null) {
    show.dispose();
    show = null;
  }
  field.setNight(p === 'show');
  bench.group.visible = p === 'bench';
  field.group.visible = p !== 'bench';
  ui.root.style.display = p === 'bench' ? '' : 'none';
  fieldUi.root.style.display = p === 'field' ? '' : 'none';
  showcap.style.display = p === 'show' ? 'block' : 'none';
  cineTop.style.opacity = p === 'show' ? '1' : '0';
  cineBot.style.opacity = p === 'show' ? '1' : '0';
  cineLeave.style.display = p === 'show' ? '' : 'none';
  showend.style.display = 'none';
  if (p !== 'show') fadeShow(0, 0.6); // never leave the black fade over the field
  window.clearTimeout(capTimer);
  window.clearTimeout(endTimer);
  if (p === 'show') {
    wakeAudio();
    const plan = solveChain(state.props, state.chain, state.shells);
    // fade up from black: kill the transition for the jump, then ease out
    cineFade.style.transition = 'none';
    cineFade.style.opacity = '1';
    void cineFade.offsetWidth;
    fadeShow(0, 1.1);
    show = startShow(scene, renderer, plan, state.props, state.shells, state.chain, onShowEnd);
    capTimer = window.setTimeout(() => {
      showcap.style.display = 'none';
    }, 3200);
  }
  bench.controls.enabled = p === 'bench';
  field.controls.enabled = p === 'field';
  field.controls.autoRotate = p === 'show';
  field.controls.autoRotateSpeed = 0.5;
  // settle the camera orientation before any input: an identity quaternion would
  // raycast straight down -Z (the phantom (7, -44.5) placement)
  field.controls.update();
  bench.controls.update();
  if (p !== 'bench') {
    armed = null;
    field.setGhost(null);
    field.setWire(null, null);
    selectedProp = null;
    selectedLink = null;
    field.select(null);
    field.selectLink(null);
    syncField();
  }
  // first visit to an unstrung field: say where the chain starts, before
  // anyone discovers it the hard way (an island of props lights nothing)
  if (p === 'field' && prev === 'bench' && state.chain.length === 0 && state.shells.length > 0) {
    fieldToast(
      state.props.some((q) => q.kind === 'lantern')
        ? 'string the fuse: select a lantern, then Wire → a rack or stake holding a shell'
        : 'place a lantern first — it is what lights the chain',
    );
  }
}

function syncField(): void {
  field.syncProps(state.props, state.shells);
  field.syncChain(state.props, state.chain);
  const plan = solveChain(state.props, state.chain, state.shells);
  fieldUi.sync({
    shelves: state.shells,
    props: state.props,
    seated: seatedIds(state),
    selected: state.props.find((q) => q.id === selectedProp) ?? null,
    armed,
    plan,
    chain: state.chain,
    selectedLink,
  });
  fieldUi.setGoEnabled(litShellCount(plan) > 0);
  persist();
}
function fieldToast(msg: string): void {
  fieldUi.toast(msg);
}
function refreshFieldUi(): void {
  syncField();
}
function tryGo(): void {
  const plan = solveChain(state.props, state.chain, state.shells);
  // the plan always contains the lanterns (they are the flame seed), so
  // "order is non-empty" is not "something will fly": count lit shells
  if (litShellCount(plan) === 0) {
    fieldToast(
      state.chain.length === 0
        ? 'nothing is lit — select a lantern, then Wire → a rack or stake holding a shell'
        : 'nothing is lit — the chain must start at a lantern and reach a shell',
    );
    return;
  }
  setPhase('show');
}
function litShellCount(plan: ChainPlan): number {
  let n = 0;
  for (const id of plan.order) {
    const p = state.props.find((q) => q.id === id);
    if (p !== undefined && p.shellIds.length > 0) n++;
  }
  return n;
}

// -- share link + autosave ---------------------------------------------------------------
const showcap = document.createElement('div');
showcap.id = 'showcap';
showcap.style.cssText =
  'position:fixed;left:50%;top:38%;transform:translate(-50%,-50%);display:none;pointer-events:none;' +
  'background:linear-gradient(180deg,#1a1e18,#242a20);border:1px solid #0c0e0a;border-radius:8px;' +
  'box-shadow:inset 0 2px 6px rgba(0,0,0,.8);color:#9fe870;text-shadow:0 0 6px rgba(120,255,120,.5);' +
  'font:700 16px/1.3 Menlo,Monaco,monospace;padding:14px 22px;text-align:center;white-space:pre-line';
showcap.textContent = 'The chain is lit.\nStep back…';
document.body.append(showcap);

// -- cinema chrome: letterbox, fade, leave hatch, end card --------------------------------
const cineTop = document.createElement('div');
const cineBot = document.createElement('div');
cineTop.id = 'cinetop';
cineBot.id = 'cinebot';
for (const [el, top] of [[cineTop, true], [cineBot, false]] as const) {
  el.style.cssText =
    'position:fixed;left:0;right:0;height:7vh;background:#050607;opacity:0;pointer-events:none;' +
    'transition:opacity .7s ease;z-index:30;' + (top ? 'top:0' : 'bottom:0');
  document.body.append(el);
}
const cineFade = document.createElement('div');
cineFade.id = 'cinefade';
cineFade.style.cssText =
  'position:fixed;inset:0;background:#050607;opacity:0;pointer-events:none;z-index:31;transition:opacity 1.1s ease';
document.body.append(cineFade);
const cineLeave = document.createElement('button');
cineLeave.type = 'button';
cineLeave.style.cssText =
  'position:fixed;left:12px;bottom:12px;z-index:32;display:none;min-height:40px;padding:0 14px;cursor:pointer;' +
  'border:1px solid #8a9096;border-radius:8px;background:linear-gradient(180deg,#f4f6f8,#c9ced4);' +
  'box-shadow:0 1px 2px rgba(0,0,0,.25),0 4px 10px rgba(0,0,0,.18);color:#33383d;font:600 12px/1 Helvetica,Arial,sans-serif';
cineLeave.textContent = '← back to field';
cineLeave.addEventListener('click', () => setPhase('field'));
document.body.append(cineLeave);
const showend = document.createElement('div');
showend.id = 'showend';
showend.style.cssText =
  'position:fixed;inset:0;z-index:40;display:none;align-items:center;justify-content:center;background:rgba(5,6,7,.78)';
const showendCard = document.createElement('div');
showendCard.style.cssText =
  'width:min(420px,86vw);border-radius:10px;overflow:hidden;border:1px solid #2e2013;' +
  'box-shadow:0 12px 40px rgba(0,0,0,.6)';
showendCard.innerHTML =
  '<div style="background:radial-gradient(130% 130% at 30% 18%,#7a5232,#5f3f26 55%,#46301d);padding:14px 16px;' +
  'border-bottom:1px solid #2e2013;text-align:center">' +
  '<span style="display:inline-block;background:linear-gradient(180deg,#f2dc94,#d9b45e 45%,#b98f3e 55%,#dcb96a);' +
  'border:1px solid #7a5f26;border-radius:4px;padding:7px 14px;color:#57431a;text-shadow:0 1px 0 rgba(255,240,200,.55);' +
  'font:700 14px/1 Helvetica,Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase">Dancing lights</span></div>' +
  '<div style="background:linear-gradient(180deg,#f4f6f8,#c9ced4);padding:14px 16px;display:flex;flex-direction:column;gap:10px">' +
  '<div id="showstats" style="background:#1a1e18;border:1px solid #0c0e0a;border-radius:6px;padding:10px 12px;' +
  'color:#9fe870;text-shadow:0 0 6px rgba(120,255,120,.5);font:700 13px/1.5 Menlo,Monaco,monospace;text-align:center"></div>' +
  '<div style="display:flex;gap:8px">' +
  '<button type="button" id="showagain" style="flex:1.2;min-height:44px;border:1px solid #8a9096;border-radius:8px;' +
  'background:linear-gradient(180deg,#f4f6f8,#c9ced4);box-shadow:0 1px 2px rgba(0,0,0,.25);color:#33383d;' +
  'font:700 12px/1 Helvetica,Arial,sans-serif;cursor:pointer">Run it again</button>' +
  '<button type="button" id="showfield" style="flex:1;min-height:44px;border:1px solid #8a9096;border-radius:8px;' +
  'background:linear-gradient(180deg,#f4f6f8,#c9ced4);box-shadow:0 1px 2px rgba(0,0,0,.25);color:#33383d;' +
  'font:700 12px/1 Helvetica,Arial,sans-serif;cursor:pointer">Back to the field</button>' +
  '</div></div>';
showend.append(showendCard);
document.body.append(showend);
showend.querySelector('#showagain')?.addEventListener('click', () => setPhase('show'));
showend.querySelector('#showfield')?.addEventListener('click', () => {
  setPhase('field');
  fieldToast('the snow settles — build another?');
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && state.phase === 'show') setPhase('field');
});
let endTimer = 0;
function fadeShow(to: number, secs: number): void {
  cineFade.style.transition = `opacity ${secs}s ease`;
  cineFade.style.opacity = String(to);
}
function onShowEnd(): void {
  fadeShow(1, 0.9);
  endTimer = window.setTimeout(() => {
    cineTop.style.opacity = '0';
    cineBot.style.opacity = '0';
    cineLeave.style.display = 'none';
    const plan = solveChain(state.props, state.chain, state.shells);
    const lit = plan.order.filter((id) => {
      const p = state.props.find((q) => q.id === id);
      return p !== undefined && p.shellIds.length > 0;
    }).length;
    // the card counts shells, not props: a rack volley is several shells
    const shells = show === null ? lit : show.shellsLaunched();
    const stats = showend.querySelector('#showstats');
    if (stats !== null) {
      stats.textContent = `${shells} shell${shells === 1 ? '' : 's'} in the sky · ${Math.round(plan.total)} s of dusk · ${state.chain.length} cut${state.chain.length === 1 ? '' : 's'} of fuse`;
    }
    showend.style.display = 'flex';
  }, 950);
}

function serialize(): string {
  return btoa(
    encodeURIComponent(
      JSON.stringify({
        sh: state.shells,
        pr: state.props,
        ch: state.chain,
        w: working,
        ni: state.nextId,
        np: state.nextPropId,
      }),
    ),
  );
}
let persistTimer = 0;
function persist(): void {
  window.clearTimeout(persistTimer);
  persistTimer = window.setTimeout(() => {
    const s = serialize();
    try {
      localStorage.setItem('d24show', s);
    } catch {
      // private mode: the share link still carries the show
    }
    history.replaceState(null, '', '#show=' + s);
  }, 400);
}
function restore(): void {
  const h = new URLSearchParams(location.hash.slice(1));
  const s = h.get('show') ?? localStorage.getItem('d24show');
  if (s === null) return;
  try {
    const d = JSON.parse(decodeURIComponent(atob(s))) as {
      sh?: ShellSpec[];
      pr?: PropSpec[];
      ch?: FuseLink[];
      w?: ShellSpec;
      ni?: number;
      np?: number;
    };
    state.shells = d.sh ?? [];
    state.props = d.pr ?? [];
    state.chain = d.ch ?? [];
    working = d.w ?? defaultSpec(1, 6);
    state.nextId = d.ni ?? 2;
    state.nextPropId = d.np ?? 1;
  } catch {
    // corrupt link: fall through to the blank bench
  }
}

// -- field placement pointers ------------------------------------------------------------
let downX = 0;
let downY = 0;
renderer.domElement.addEventListener('pointerdown', (e) => {
  downX = e.clientX;
  downY = e.clientY;
});
renderer.domElement.addEventListener('pointerup', (e) => {
  if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return; // orbit drag, not a tap
  if (state.phase === 'bench') {
    // tap a shelved shell to load it for edit (and delete)
    const id = bench.pickShelf(e.clientX, e.clientY, renderer.domElement);
    if (id !== null) loadShelfShell(id);
    return;
  }
  if (state.phase !== 'field') return;
  const hit = field.raycast(e.clientX, e.clientY, renderer.domElement);
  if (hit === null) return;
  const tool = armed; // alias: narrowing doesn't carry into closures (TS7)
  if (hit.kind === 'go') {
    // the plinth is GO only when no tool is armed: a tap that places or wires
    // a prop near it must not launch the show instead
    if (tool === null) tryGo();
    return;
  }
  if (hit.kind === 'link') {
    selectedLink = hit.linkIndex;
    selectedProp = null;
    field.select(null);
    field.selectLink(selectedLink);
    syncField();
    return;
  }
  if (tool === null) {
    // prop hit selects it; a ground tap near a prop selects that prop too
    // (racks and stakes are thin — pixel-perfect taps are not a fair ask)
    const near =
      hit.kind === 'prop'
        ? state.props.find((q) => q.id === hit.propId) ?? null
        : state.props.find((q) => Math.hypot(q.x - hit.x, q.z - hit.z) < 0.9) ?? null;
    selectedProp = near === null ? null : near.id;
    selectedLink = null;
    field.select(null);
    field.selectLink(null);
    field.select(selectedProp);
    syncField();
    return;
  }
  if (tool.kind === 'wire') {
    // drop the wire on another prop: that's a cut of fuse between them.
    // Ground taps near a prop count too — stakes are thin, pixel-perfect is not a fair ask.
    let target: number | null = null;
    if (hit.kind === 'prop' && hit.propId !== null && hit.propId !== tool.from) {
      target = hit.propId;
    } else if (hit.kind === 'ground') {
      const near = state.props.find((q) => Math.hypot(q.x - hit.x, q.z - hit.z) < 0.9 && q.id !== tool.from);
      if (near !== undefined) target = near.id;
    }
    if (target !== null) {
      state.chain.push({ from: tool.from, to: target, color: 'yellow', ft: 0.25 });
      selectedLink = state.chain.length - 1;
      armed = null;
      field.setWire(null, null);
      syncField();
    }
    return;
  }
  const snap = (v: number): number => Math.round(v * 2) / 2;
  if (Math.abs(hit.x) > 20 || Math.abs(hit.z) > 20) {
    // a tap that raycasts to the horizon is not a placement: say so, keep the field sane
    fieldToast('too far out — set it in the field');
    return;
  }
  if (tool.kind === 'rack' || tool.kind === 'stake' || tool.kind === 'lantern') {
    state.props.push({
      id: state.nextPropId++,
      kind: tool.kind,
      caliber: tool.kind === 'rack' ? tool.caliber : 4,
      x: snap(hit.x),
      z: snap(hit.z),
      shellIds: [],
    });
    syncField();
    return;
  }
  // shell tool
  if (tool.kind !== 'shell') return;
  const shellId = tool.shellId;
  const sh = state.shells.find((s) => s.id === shellId);
  if (sh === undefined) return;
  if (hit.kind === 'prop') {
    const p = state.props.find((q) => q.id === hit.propId);
    if (p === undefined) return;
    if (p.kind === 'rack') {
      if (p.shellIds.length >= 3) {
        fieldToast('that rack is full');
        return;
      }
      if (p.caliber !== sh.caliber) {
        fieldToast(`tubes are ${p.caliber}" — this shell is ${sh.caliber}"`);
        return;
      }
      p.shellIds.push(sh.id);
    } else {
      if (p.shellIds.length >= 1) {
        fieldToast('one shell per stake');
        return;
      }
      p.shellIds.push(sh.id);
      p.caliber = sh.caliber;
    }
  } else {
    // ground: a dropped shell finds a nearby holder first (idiot-proof), else grows its own stake
    const near = state.props.find((q) => Math.hypot(q.x - hit.x, q.z - hit.z) < 0.8);
    if (near !== undefined) {
      if (near.kind === 'rack') {
        if (near.shellIds.length >= 3) fieldToast('that rack is full');
        else if (near.caliber !== sh.caliber) fieldToast(`tubes are ${near.caliber}" — this shell is ${sh.caliber}"`);
        else near.shellIds.push(sh.id);
      } else if (near.shellIds.length >= 1) {
        fieldToast('one shell per stake');
      } else {
        near.shellIds.push(sh.id);
        near.caliber = sh.caliber;
      }
    } else {
      state.props.push({
        id: state.nextPropId++,
        kind: 'stake',
        caliber: sh.caliber,
        x: snap(hit.x),
        z: snap(hit.z),
        shellIds: [sh.id],
      });
    }
  }
  syncField();
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (state.phase !== 'field') return;
  const tool = armed;
  if (tool === null) return;
  const shellId = tool.kind === 'shell' ? tool.shellId : -1;
  const hit = field.raycast(e.clientX, e.clientY, renderer.domElement);
  if (hit === null) return;
  const snap = (v: number): number => Math.round(v * 2) / 2;
  if (tool.kind === 'wire') {
    const from = state.props.find((q) => q.id === tool.from);
    field.setWire(from === undefined ? null : { x: from.x, z: from.z }, { x: hit.x, z: hit.z });
    return;
  }
  field.setWire(null, null);
  const ghost =
    tool.kind === 'rack'
      ? field.makeRackGhost(tool.caliber)
      : tool.kind === 'stake'
        ? field.makeStakeGhost(4)
        : tool.kind === 'lantern'
          ? field.makeLanternGhost()
          : field.makeShellGhost(state.shells.find((s) => s.id === shellId) ?? defaultSpec(1, 4));
  ghost.position.set(snap(hit.x), 0, snap(hit.z));
  field.setGhost(ghost);
});

// -- sizing -----------------------------------------------------------------------------
function resize(): void {
  const w = renderer.domElement.clientWidth || window.innerWidth;
  const h = renderer.domElement.clientHeight || window.innerHeight;
  renderer.setSize(w, h, false);
  bench.setResolution(w, h);
  const cam = bench.controls.object as THREE.PerspectiveCamera;
  cam.aspect = w / h;
  // portrait phones: widen the vertical fov so the bench still fits the narrow frame
  cam.fov = cam.aspect < 0.9 ? 58 : cam.aspect < 1.2 ? 46 : 38;
  cam.updateProjectionMatrix();
  field.camera.aspect = w / h;
  field.camera.fov = w / h < 0.9 ? 60 : 45;
  field.camera.updateProjectionMatrix();
  if (show !== null) {
    show.camera.aspect = w / h;
    show.camera.updateProjectionMatrix();
  }
}
const ro = new ResizeObserver(resize);
ro.observe(renderer.domElement);
window.addEventListener('resize', resize);
resize();

// static shadows: nothing on the bench moves except the shell; refresh on rebuild
renderer.shadowMap.autoUpdate = false;
let shadowDirty = 2; // first frames + a couple after each rebuild
const origApply = bench.apply.bind(bench);
bench.apply = (s: ShellSpec) => {
  origApply(s);
  shadowDirty = 2;
};

// -- loop -------------------------------------------------------------------------------
setPhase('bench'); // boot into a known chrome state: both chromes exist in the DOM at load
const clock = new THREE.Clock();
function frame(): void {
  try {
    const dt = Math.min(clock.getDelta(), 0.1);
    if (state.phase === 'bench') {
      bench.controls.update();
      renderer.render(scene, bench.controls.object as THREE.PerspectiveCamera);
    } else if (state.phase === 'show' && show !== null) {
      field.update(dt); // snow keeps falling behind the show camera
      show.update(dt);
      renderer.render(scene, show.camera);
    } else {
      field.controls.update();
      field.update(dt);
      renderer.render(scene, field.camera);
    }
    if (shadowDirty > 0) {
      renderer.shadowMap.needsUpdate = true;
      shadowDirty--;
    }
  } catch (err) {
    (window as unknown as { lastFrameError?: string }).lastFrameError =
      err instanceof Error ? (err.stack ?? err.message) : String(err);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// -- debug handle (probe-driven verification, workspace pattern) ------------------------
(window as unknown as { day24?: unknown }).day24 = {
  state,
  spec: () => working,
  set: (patch: Partial<ShellSpec>) => applyWorking(patch),
  shelve: (name: string) => shelveShell(name),
  bench,
  field,
  fieldUi,
  setPhase,
  chain: () => state.chain,
  plan: () => solveChain(state.props, state.chain, state.shells),
  tryGo,
  sel: () => ({ prop: selectedProp, link: selectedLink, armed }),
  arm: (t: FieldTool | null) => {
    armed = t;
    refreshFieldUi();
  },
  armedTool: () => armed,
  showT: () => (show === null ? -1 : show.time()),
  showBursts: () => (show === null ? -1 : show.bursts()),
  showDbg: () => (show === null ? null : show.dbg()),
  showBurstTimes: () => (show === null ? [] : show.burstTimes()),
  showShells: () => (show === null ? -1 : show.shellsLaunched()),
  showFrame: () => (show === null ? null : show.frame()),
  showMaxNdc: () => (show === null ? -9 : show.maxStarNdc()),
  editing: () => editingId,
  showFreeze: (on: boolean) => show?.freeze(on),
  showAlive: () => (show === null ? -1 : show.alive()),
  select: (id: number | null) => {
    selectedProp = id;
    field.select(id);
    syncField();
  },
  renderer,
  scene,
  THREE,
};