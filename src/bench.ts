// Day 24 — the garage workbench: bench, pegboard, tools, the cutaway shell and its ghost arc.
// The cutaway is built from partial-lathe sphere sectors (no CSG): a 270° casing with two
// half-annulus cut caps, and full-solid interior layers read through the wedge.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import {
  arcPoints,
  apexMeters,
  burstHeightM,
  clamp01,
  flight,
  fuseSeconds,
  PATTERNS,
  POWDER_BAND,
  starLayout,
  zoneOf,
  type ShellSpec,
} from './state';
import { chartTexture, kraftTexture, pegboardTexture, powderTexture, rustTexture, woodTexture } from './materials';

export interface BenchHandle {
  group: THREE.Group;
  controls: OrbitControls;
  /** Rebuild the cutaway shell + ghost arc for a spec (any change). */
  apply(spec: ShellSpec): void;
  /** Labeled shells waiting on the ready shelf; selectedId gets the brass ring. */
  syncShelf(shells: ShellSpec[], selectedId?: number | null): void;
  /** Tap a shelved shell (ball or name tag): its id, or null. */
  pickShelf(cx: number, cy: number, dom: HTMLElement): number | null;
  /** LineMaterial resolution: call on every resize. */
  setResolution(w: number, h: number): void;
  launchPoint: THREE.Vector3;
}

// -- shared materials (created once, reused by every rebuild) -------------------------
const M = {
  wood: null as unknown as THREE.MeshPhysicalMaterial,
  kraft: null as unknown as THREE.MeshStandardMaterial,
  kraftIn: null as unknown as THREE.MeshStandardMaterial,
  powder: null as unknown as THREE.MeshStandardMaterial,
  powderFine: null as unknown as THREE.MeshStandardMaterial,
  clay: null as unknown as THREE.MeshStandardMaterial,
  steel: null as unknown as THREE.MeshStandardMaterial,
  rust: null as unknown as THREE.MeshStandardMaterial,
  cord: null as unknown as THREE.MeshStandardMaterial,
  fuseCord: null as unknown as THREE.MeshStandardMaterial,
};

function initMaterials(): void {
  const wood = woodTexture();
  M.wood = new THREE.MeshPhysicalMaterial({
    map: wood,
    roughness: 0.62,
    metalness: 0,
    clearcoat: 0.55,
    clearcoatRoughness: 0.3,
  });
  const kraft = kraftTexture();
  M.kraft = new THREE.MeshStandardMaterial({ map: kraft, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  M.kraftIn = new THREE.MeshStandardMaterial({ color: 0x8a6a44, roughness: 0.95, metalness: 0, side: THREE.BackSide });
  M.powder = new THREE.MeshStandardMaterial({ map: powderTexture(false), roughness: 0.98, metalness: 0 });
  M.powderFine = new THREE.MeshStandardMaterial({ map: powderTexture(true), roughness: 1, metalness: 0 });
  M.clay = new THREE.MeshStandardMaterial({ color: 0xb08d62, roughness: 0.95, metalness: 0 });
  M.steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.35, metalness: 0.9 });
  M.rust = new THREE.MeshStandardMaterial({ map: rustTexture(9), roughness: 0.9, metalness: 0.35 });
  M.cord = new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.9, metalness: 0 });
  M.fuseCord = new THREE.MeshStandardMaterial({ color: 0x8a2a1a, roughness: 0.85, metalness: 0 });
}

/** Half-annulus cut cap in local XY (u ≥ 0), oriented onto a wedge boundary plane. */
function cutCap(R: number, t: number, phi: number): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, R, -Math.PI / 2, Math.PI / 2, false);
  shape.lineTo(0, R - t);
  shape.absarc(0, 0, R - t, Math.PI / 2, -Math.PI / 2, true);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape, 24);
  const mesh = new THREE.Mesh(geo, M.kraft);
  // map local X -> horizontal boundary direction, local Y -> world Y
  const d = new THREE.Vector3(-Math.cos(phi), 0, Math.sin(phi));
  const up = new THREE.Vector3(0, 1, 0);
  const n = new THREE.Vector3().crossVectors(d, up);
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(d, up, n));
  return mesh;
}

/** The cutaway shell for a spec; local origin = shell centre. */
function buildShell(spec: ShellSpec): THREE.Group {
  const g = new THREE.Group();
  const R = (spec.caliber * 0.0254) / 2; // metres, real scale
  const t = R * 0.09;
  const phiStart = Math.PI * 0.75;
  const phiLen = Math.PI * 1.5; // 90° wedge missing, centred on +Z

  // casing: outer sector (double-sided so the interior wall reads) + inner darker sector
  const outer = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 32, phiStart, phiLen), M.kraft);
  const inner = new THREE.Mesh(new THREE.SphereGeometry(R - t, 32, 24, phiStart, phiLen), M.kraftIn);
  g.add(outer, inner);
  // cut caps close the wall thickness on both wedge boundaries (phi 0.25π & 0.75π)
  g.add(cutCap(R, t, Math.PI * 0.25), cutCap(R, t, Math.PI * 0.75));

  const innerR = R - t;
  // clay base plug
  if (spec.hasClay) {
    const clay = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.8, R * 0.92, R * 0.5, 24), M.clay);
    clay.position.y = -innerR + R * 0.25;
    g.add(clay);
  }
  // lift charge: powder column whose height tracks grams inside the safe band
  const [lo, hi] = POWDER_BAND[spec.caliber];
  const fill = clamp01((spec.powderG - lo) / (hi - lo));
  const liftH = R * (0.25 + 0.5 * fill);
  const lift = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.72, R * 0.78, liftH, 24), M.powder);
  lift.position.y = -innerR + (spec.hasClay ? R * 0.5 : 0) + liftH / 2;
  g.add(lift);
  const liftTop = lift.position.y + liftH / 2;

  // burst charge: fine powder heart at the star line
  const starY = R * 0.18;
  if (spec.burstCharge) {
    const burst = new THREE.Mesh(new THREE.SphereGeometry(R * 0.24, 16, 12), M.powderFine);
    burst.position.y = starY;
    g.add(burst);
  }
  // delay fuse: channel from the lift charge up past the burst, cord exits the back
  const channel = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.07, R * 0.07, starY + R * 0.5 - liftTop, 8), M.cord);
  channel.position.y = (liftTop + starY + R * 0.5) / 2;
  g.add(channel);
  const exit = new THREE.Vector3(-R * 0.55, R * 0.72, -R * 0.5);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, starY + R * 0.5, 0),
    new THREE.Vector3(exit.x * 0.5, exit.y * 0.9, exit.z * 0.5),
    exit,
    new THREE.Vector3(exit.x * 1.5, exit.y + R * 0.25, exit.z * 1.5),
  ]);
  const cordMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, R * 0.05, 6), M.fuseCord);
  g.add(cordMesh);

  // stars: per-pattern bed layout (same source the show sim will use)
  const pat = PATTERNS[spec.pattern];
  // a whisper of fill light inside the wedge so the cutaway reads, not a black hole
  const glow = new THREE.PointLight(0xffe0b0, 0.03, 0.4, 2);
  glow.position.set(0, R * 0.2, R * 0.3);
  g.add(glow);
  const starGeo = new THREE.SphereGeometry(R * 0.09, 8, 6);
  const bed = starLayout(spec.pattern, pat.stars);
  bed.forEach((p, i) => {
    const zone = zoneOf(i, bed.length, pat.zones);
    const color = spec.zoneColors[zone] ?? '#ff2a1a';
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color),
      roughness: 0.6,
      metalness: 0.1,
      emissive: new THREE.Color(color),
      emissiveIntensity: 0.15,
    });
    const s = new THREE.Mesh(starGeo, mat);
    s.position.set(p[0]! * R * 0.62, starY + p[1]! * R * 0.62, p[2]! * R * 0.62);
    g.add(s);
  });
  return g;
}

/** Ghost arc: monotonic scene mapping so "low powder = short arc" reads, labels stay true. */
function drawArc(
  arcLine: Line2,
  apexMark: THREE.Object3D,
  burstMark: THREE.Object3D,
  label: THREE.Sprite,
  spec: ShellSpec,
): void {
  const hApex = apexMeters(spec.caliber, spec.powderG);
  const maxH = 1.4 * 600 * 0.3048; // 6" at top of band
  const sceneH = 0.22 + 0.6 * clamp01(hApex / maxH);
  const pts = arcPoints(hApex, 48);
  const k = sceneH / Math.max(hApex, 0.01);
  const flat: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i] as [number, number];
    flat.push(0, p[1] * k, 0);
  }
  arcLine.geometry.setPositions(flat);
  arcLine.computeLineDistances();
  const tFuse = fuseSeconds(spec.fuseColor, spec.fuseFt);
  const hBurst = burstHeightM(hApex, tFuse);
  const yB = Math.min(hBurst, hApex) * k;
  apexMark.position.set(0, sceneH, 0);
  burstMark.position.set(0, yB, 0);
  const { tApex } = flight(hApex);
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(12,14,10,.85)';
    ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = '#9fe870';
    ctx.strokeRect(2, 2, 252, 60);
    ctx.fillStyle = '#9fe870';
    ctx.font = '700 20px Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`APEX ${Math.round(hApex)} m · ${tApex.toFixed(1)} s`, 128, 42);
  }
  const lt = new THREE.CanvasTexture(c);
  lt.colorSpace = THREE.SRGBColorSpace;
  (label.material as THREE.SpriteMaterial).map?.dispose();
  (label.material as THREE.SpriteMaterial).map = lt;
  (label.material as THREE.SpriteMaterial).needsUpdate = true;
  // centred above the apex: the arc ceiling keeps it clear of the toolbar on desktop
  // and of the screen edge on portrait phones
  label.position.set(0, sceneH + 0.1, 0);
  label.scale.set(0.62, 0.155, 1);
}

export function buildBench(scene: THREE.Scene, dom: HTMLElement): BenchHandle {
  initMaterials();
  const group = new THREE.Group();
  scene.add(group);

  // -- bench --------------------------------------------------------------------------
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.07, 0.85), M.wood);
  top.position.set(0, 0.9, 0);
  top.receiveShadow = true;
  top.castShadow = true;
  group.add(top);
  const legGeo = new THREE.BoxGeometry(0.07, 0.9, 0.07);
  for (const [x, z] of [
    [-0.78, -0.36],
    [0.78, -0.36],
    [-0.78, 0.36],
    [0.78, 0.36],
  ] as const) {
    const leg = new THREE.Mesh(legGeo, M.wood);
    leg.position.set(x, 0.45, z);
    leg.castShadow = true;
    group.add(leg);
  }
  // pegboard wall
  const peg = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 1.15, 0.03),
    new THREE.MeshStandardMaterial({ map: pegboardTexture(), roughness: 0.85, metalness: 0 }),
  );
  peg.position.set(0, 1.55, -0.44);
  peg.receiveShadow = true;
  group.add(peg);
  // wall chart (the diegetic tutorial)
  const chart = new THREE.Mesh(
    new THREE.PlaneGeometry(0.52, 0.52),
    new THREE.MeshStandardMaterial({ map: chartTexture(), roughness: 0.9, metalness: 0 }),
  );
  chart.position.set(0.18, 1.66, -0.42);
  group.add(chart);
  // fuse spools on hooks
  const spoolColors = [0x2e8b3a, 0xd8b62a, 0xc24a3a];
  spoolColors.forEach((col, i) => {
    const hook = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.06, 6), M.steel);
    hook.rotation.x = Math.PI / 2;
    hook.position.set(-0.62 + i * 0.16, 1.72, -0.41);
    group.add(hook);
    const spool = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.045, 20),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.7, metalness: 0 }),
    );
    spool.rotation.x = Math.PI / 2;
    spool.position.set(-0.62 + i * 0.16, 1.66, -0.4);
    spool.castShadow = true;
    group.add(spool);
  });
  // brass scale with LCD
  const scale = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.17), M.steel);
  scale.position.set(0.55, 0.96, 0.18);
  scale.castShadow = true;
  group.add(scale);
  const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.012, 24), M.steel);
  pan.position.set(0.55, 0.995, 0.18);
  group.add(pan);
  // powder tins
  for (let i = 0; i < 3; i++) {
    const tin = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.13, 20), M.rust);
    tin.position.set(-0.55 + i * 0.13, 1.0, 0.22 - i * 0.05);
    tin.castShadow = true;
    group.add(tin);
  }
  // ready-shelf plank (shells hop here in round 2)
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.03, 0.2), M.wood);
  shelf.position.set(-0.45, 1.28, -0.3);
  shelf.castShadow = true;
  group.add(shelf);
  const shelfRoot = new THREE.Group();
  group.add(shelfRoot);

  /** Labeled shells waiting on the shelf (the field's inventory). */
  function syncShelf(shells: ShellSpec[], selectedId: number | null = null): void {
    shelfRoot.clear();
    const shown = shells.slice(-6);
    shown.forEach((s, i) => {
      const R = Math.max((s.caliber * 0.0254) / 2, 0.045);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(R, 20, 14), M.kraft);
      ball.position.set(-0.72 + i * 0.115, 1.295 + R, -0.3);
      ball.castShadow = true;
      ball.userData.shellId = s.id;
      shelfRoot.add(ball);
      if (s.id === selectedId) {
        // brass ring under the shell being edited: selection you can see
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(R * 1.25, R * 0.12, 10, 28),
          new THREE.MeshStandardMaterial({ color: 0xd9b45e, metalness: 0.9, roughness: 0.25 }),
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.set(ball.position.x, ball.position.y - R * 0.55, ball.position.z);
        shelfRoot.add(ring);
      }
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 64;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#d9b45e';
        ctx.fillRect(0, 0, 256, 64);
        ctx.strokeStyle = '#7a5f26';
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, 252, 60);
        ctx.fillStyle = '#57431a';
        ctx.font = '700 24px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillText(s.name.slice(0, 14), 128, 41);
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      const tag = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: t, transparent: true, toneMapped: false }),
      );
      tag.position.set(ball.position.x, ball.position.y + R + 0.05, ball.position.z + 0.08);
      tag.scale.set(0.11, 0.028, 1);
      tag.userData.shellId = s.id;
      shelfRoot.add(tag);
    });
  }

  // -- bulb + light rig ---------------------------------------------------------------
  const bulbCord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.9, 6), M.cord);
  bulbCord.position.set(0.1, 2.55, 0.25);
  group.add(bulbCord);
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.035, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffc37a, emissiveIntensity: 4, roughness: 0.4 }),
  );
  bulb.position.set(0.1, 2.08, 0.25);
  group.add(bulb);
  const key = new THREE.SpotLight(0xffd9a3, 40, 0, Math.PI / 3.2, 0.45, 2);
  key.position.set(0.35, 2.3, 0.7);
  key.target.position.set(0, 0.95, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.03;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 6;
  group.add(key, key.target);
  const fill = new THREE.HemisphereLight(0x51617e, 0x241b12, 0.3);
  group.add(fill);

  // -- mortar + shell + arc ------------------------------------------------------------
  const shellRoot = new THREE.Group();
  group.add(shellRoot);
  const mortarRoot = new THREE.Group();
  group.add(mortarRoot);
  const arcLine = new Line2(
    new LineGeometry(),
    new LineMaterial({
      color: 0xffc400,
      linewidth: 4,
      dashed: true,
      dashSize: 0.06,
      gapSize: 0.045,
      transparent: true,
      opacity: 1,
      toneMapped: false, // UI overlay: keep the yellow punchy through ACES
    }),
  );
  const apexMark = new THREE.Mesh(
    new THREE.TorusGeometry(0.08, 0.012, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xffc400, toneMapped: false }),
  );
  apexMark.rotation.set(0, 0.485, 0); // face the default camera so the ring reads as a ring
  const burstMark = new THREE.Mesh(
    new THREE.SphereGeometry(0.022, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xff8820, toneMapped: false }),
  );
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
  group.add(arcLine);
  arcLine.add(apexMark, burstMark, label); // children of the arc: local coords = height above launch

  const launchPoint = new THREE.Vector3();

  function placeMortar(R: number): void {
    mortarRoot.clear();
    const tube = new THREE.Mesh(
      new THREE.CylinderGeometry(R * 1.22, R * 1.22, R * 1.2, 24, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x3a3f45, roughness: 0.5, metalness: 0.7, side: THREE.DoubleSide }),
    );
    tube.position.y = 0.935 + R * 0.6;
    tube.castShadow = true;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R * 1.22, R * 0.06, 8, 24), M.steel);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.935 + R * 1.2;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.9, R * 2.1, R * 0.5, 24), M.clay);
    base.position.y = 0.935 + R * 0.25;
    base.castShadow = true;
    base.receiveShadow = true;
    mortarRoot.add(tube, rim, base);
    // shell nested in the mouth: most of it above the rim so the cutaway reads
    shellRoot.position.set(0, 0.935 + R * 1.7, 0);
    launchPoint.set(0, 0.935 + R * 1.2, 0);
    arcLine.position.copy(launchPoint);
  }

  function rebuildShell(next: ShellSpec): void {
    const R = (next.caliber * 0.0254) / 2;
    placeMortar(R);
    shellRoot.clear();
    // turn the cut wedge toward the default camera azimuth (~28° from +Z)
    shellRoot.rotation.y = 0.485;
    const shell = buildShell(next);
    shell.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = true;
    });
    shellRoot.add(shell);
    refreshArc(next);
  }

  function refreshArc(next: ShellSpec): void {
    drawArc(arcLine, apexMark, burstMark, label, next);
  }

  // -- camera -------------------------------------------------------------------------
  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 40);
  camera.position.set(1.0, 1.8, 1.9);
  const controls = new OrbitControls(camera, dom);
  controls.target.set(0, 1.25, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.minDistance = 0.9;
  controls.maxDistance = 4.2;
  controls.minPolarAngle = 0.7;
  controls.maxPolarAngle = 1.5;

  const shelfRay = new THREE.Raycaster();
  function pickShelf(cx: number, cy: number, dom: HTMLElement): number | null {
    const r = dom.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((cx - r.left) / r.width) * 2 - 1,
      -((cy - r.top) / r.height) * 2 + 1,
    );
    camera.updateMatrixWorld();
    group.updateMatrixWorld(true);
    shelfRay.setFromCamera(ndc, camera);
    const hits = shelfRay.intersectObjects(shelfRoot.children, false);
    for (const h of hits) {
      const id = h.object.userData.shellId;
      if (id !== undefined) return id as number;
    }
    return null;
  }

  return {
    group,
    controls,
    apply: (s: ShellSpec) => rebuildShell(s),
    syncShelf,
    pickShelf,
    setResolution: (w: number, h: number) => {
      (arcLine.material as LineMaterial).resolution.set(w, h);
    },
    launchPoint,
  };
}