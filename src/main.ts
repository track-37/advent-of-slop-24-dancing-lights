// Day 24 — "Dancing lights": entry point. One canvas, three scene states (bench / field /
// show); round 1 ships the bench. rAF wrapped in try/catch (workspace day-14 lesson).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildBench, type BenchHandle } from './bench';
import { buildUi, type UiHandle } from './ui';
import { defaultSpec, PATTERNS, type Caliber, type FuseColor, type PatternId, type ShellSpec } from './state';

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
  nextId: 1,
};
let working: ShellSpec = defaultSpec(1, 6);
const undoStack: ShellSpec[] = [];

// -- bench ------------------------------------------------------------------------------
const bench: BenchHandle = buildBench(scene, renderer.domElement);
bench.apply(working);
bench.syncShelf(state.shells);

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
  onJar: (zone: number, color: string) => {
    const zc = working.zoneColors.slice();
    const zones = PATTERNS[working.pattern].zones;
    while (zc.length < zones) zc.push('#ff2a1a');
    zc[zone] = color;
    applyWorking({ zoneColors: zc });
  },
  onShelve: (name: string) => {
    if (state.shells.length >= 12) return; // shelf full: tags will say so in round 3
    state.shells.push({ ...working, name });
    working = defaultSpec(state.nextId++, working.caliber);
    undoStack.length = 0;
    bench.apply(working);
    ui.sync(working);
    bench.syncShelf(state.shells);
  },
  onUndo: () => {
    const prev = undoStack.pop();
    if (prev === undefined) return;
    working = prev;
    bench.apply(working);
    ui.sync(working);
  },
  onStrip: () => applyWorking(defaultSpec(working.id, working.caliber)),
});
ui.sync(working);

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
function frame(): void {
  try {
    bench.controls.update();
    if (shadowDirty > 0) {
      renderer.shadowMap.needsUpdate = true;
      shadowDirty--;
    }
    renderer.render(scene, bench.controls.object as THREE.PerspectiveCamera);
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
  bench,
  renderer,
  scene,
};