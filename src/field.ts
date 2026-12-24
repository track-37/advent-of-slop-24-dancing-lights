// Day 24 — the field: a snowy field at dusk with falling snow, a tree-line, fence and hay
// bales, and placeable mortar racks / stakes / shells. One Points snow system (recycled,
// sway + wind), gradient dusk sky as backdrop + IBL, tight static-ish shadow rig.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { softSprite } from './materials';
import { linkSeconds, type Caliber, type FuseColor, type FuseLink, type PropSpec, type ShellSpec } from './state';

export interface FieldHit {
  kind: 'ground' | 'prop' | 'link' | 'go';
  propId: number | null;
  linkIndex: number | null;
  x: number;
  z: number;
}

export interface FieldHandle {
  group: THREE.Group;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  update(dt: number): void;
  raycast(cx: number, cy: number, canvas: HTMLCanvasElement): FieldHit | null;
  syncProps(props: PropSpec[], shells: ShellSpec[]): void;
  syncChain(props: PropSpec[], chain: FuseLink[]): void;
  select(id: number | null): void;
  selectLink(index: number | null): void;
  setGhost(obj: THREE.Object3D | null): void;
  setWire(from: { x: number; z: number } | null, to: { x: number; z: number } | null): void;
  setNight(on: boolean): void;
  makeRackGhost(caliber: Caliber): THREE.Object3D;
  makeStakeGhost(caliber: Caliber): THREE.Object3D;
  makeLanternGhost(): THREE.Object3D;
  makeShellGhost(shell: ShellSpec): THREE.Object3D;
}

const M = {
  wood: null as unknown as THREE.MeshStandardMaterial,
  steel: null as unknown as THREE.MeshStandardMaterial,
  kraft: null as unknown as THREE.MeshStandardMaterial,
  straw: null as unknown as THREE.MeshStandardMaterial,
  snow: null as unknown as THREE.MeshStandardMaterial,
};

function shellRadius(caliber: Caliber): number {
  return (caliber * 0.0254) / 2;
}

function buildPropMesh(p: PropSpec, shells: ShellSpec[], ghost: boolean): THREE.Group {
  const g = new THREE.Group();
  const mat = (m: THREE.Material): THREE.Material => {
    if (!ghost) return m;
    const c = m.clone();
    c.transparent = true;
    c.opacity = 0.45;
    c.depthWrite = false;
    return c;
  };
  if (p.kind === 'rack') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.09, 0.55), mat(M.wood));
    base.position.y = 0.045;
    base.castShadow = !ghost;
    g.add(base);
    for (const sx of [-0.52, 0.52]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.5, 0.5), mat(M.wood));
      brace.position.set(sx, 0.25, 0);
      g.add(brace);
    }
    const R = shellRadius(p.caliber);
    for (let i = 0; i < 3; i++) {
      const tube = new THREE.Mesh(
        new THREE.CylinderGeometry(R * 1.3, R * 1.3, R * 2.4, 16, 1, true),
        mat(M.steel),
      );
      tube.position.set(-0.3 + i * 0.3, 0.09 + R * 1.2, 0);
      g.add(tube);
    }
    // seated shells sit in the tube mouths
    p.shellIds.forEach((sid, i) => {
      const s = shells.find((sh) => sh.id === sid);
      if (!s) return;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(shellRadius(s.caliber), 18, 12), mat(M.kraft));
      ball.position.set(-0.3 + i * 0.3, 0.09 + R * 2.4 + shellRadius(s.caliber) * 0.55, 0);
      ball.castShadow = !ghost;
      g.add(ball);
    });
  } else if (p.kind === 'lantern') {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.7, 8), mat(M.wood));
    post.position.y = 0.35;
    g.add(post);
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.2, 0.16),
      new THREE.MeshStandardMaterial({
        color: 0xffc46a,
        emissive: 0xff9a3a,
        emissiveIntensity: ghost ? 0.4 : 2.2,
        roughness: 0.4,
        transparent: ghost,
        opacity: ghost ? 0.45 : 1,
      }),
    );
    glass.position.y = 0.8;
    g.add(glass);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.1, 4), mat(M.steel));
    cap.position.y = 0.95;
    g.add(cap);
    if (!ghost) {
      const flame = new THREE.PointLight(0xffa040, 1.2, 3, 2);
      flame.position.set(0, 0.8, 0);
      g.add(flame);
    }
  } else {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.55, 10), mat(M.wood));
    post.position.y = 0.275;
    post.castShadow = !ghost;
    g.add(post);
    const R = shellRadius(p.caliber);
    const cup = new THREE.Mesh(new THREE.TorusGeometry(R * 1.05, R * 0.16, 8, 20), mat(M.steel));
    cup.rotation.x = Math.PI / 2;
    cup.position.y = 0.55;
    g.add(cup);
    p.shellIds.forEach((sid) => {
      const s = shells.find((sh) => sh.id === sid);
      if (!s) return;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(shellRadius(s.caliber), 18, 12), mat(M.kraft));
      ball.position.y = 0.55 + shellRadius(s.caliber) * 0.8;
      ball.castShadow = !ghost;
      g.add(ball);
    });
  }
  g.position.set(p.x, 0, p.z);
  g.userData.propId = p.id;
  return g;
}

export function buildField(scene: THREE.Scene, dom: HTMLElement): FieldHandle {
  const group = new THREE.Group();
  scene.add(group);

  M.wood = new THREE.MeshStandardMaterial({ color: 0x6a4a2c, roughness: 0.85, metalness: 0 });
  M.steel = new THREE.MeshStandardMaterial({ color: 0x3a3f45, roughness: 0.5, metalness: 0.7, side: THREE.DoubleSide });
  M.kraft = new THREE.MeshStandardMaterial({ color: 0xb08a58, roughness: 0.9, metalness: 0 });
  M.straw = new THREE.MeshStandardMaterial({ color: 0xc8a852, roughness: 1, metalness: 0 });
  M.snow = new THREE.MeshStandardMaterial({ color: 0xb9c6d6, roughness: 0.9, metalness: 0, vertexColors: true });

  // -- dusk sky dome (backdrop + IBL source) -------------------------------------------
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 64;
  skyCanvas.height = 512;
  const sctx = skyCanvas.getContext('2d');
  if (sctx) {
    const grad = sctx.createLinearGradient(0, 0, 0, 512);
    // sphere v: 0 = zenith, 0.5 = horizon, 1 = nadir — put the dusk band AT 0.5
    grad.addColorStop(0, '#0b1026');
    grad.addColorStop(0.3, '#1b1a38');
    grad.addColorStop(0.46, '#43305a');
    grad.addColorStop(0.5, '#c65f3f');
    grad.addColorStop(0.53, '#e88a4a');
    grad.addColorStop(0.57, '#403040');
    grad.addColorStop(1, '#191420');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 64, 512);
  }
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(90, 32, 24),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }),
  );
  group.add(sky);

  // -- ground ----------------------------------------------------------------------------
  const groundGeo = new THREE.PlaneGeometry(140, 140, 48, 48);
  groundGeo.rotateX(-Math.PI / 2);
  {
    const pos = groundGeo.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    const cA = new THREE.Color(0xcfd9e4);
    const cB = new THREE.Color(0xaebdce);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, (Math.sin(x * 0.35) * Math.cos(z * 0.3) + Math.sin(x * 0.11 + z * 0.17)) * 0.05);
      const t = 0.5 + 0.5 * Math.sin(x * 0.23 + 1.7) * Math.cos(z * 0.19);
      const c = cA.clone().lerp(cB, t * 0.5);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    groundGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    groundGeo.computeVertexNormals();
  }
  const ground = new THREE.Mesh(groundGeo, M.snow);
  ground.receiveShadow = true;
  group.add(ground);

  // -- tree-line (hides the fog seam), village lights, sun -------------------------------
  const treeGeo = new THREE.ConeGeometry(1, 1, 6);
  const trees = new THREE.InstancedMesh(
    treeGeo,
    new THREE.MeshStandardMaterial({ color: 0x0e1512, roughness: 1, metalness: 0 }),
    64,
  );
  {
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    const ps = new THREE.Vector3();
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2 + Math.sin(i * 7.3) * 0.2;
      const r = 48 + ((i * 37) % 13);
      const h = 5 + ((i * 13) % 5);
      ps.set(Math.cos(a) * r, h / 2 - 0.2, Math.sin(a) * r);
      sc.set(1.6 + ((i * 7) % 3), h, 1.6 + ((i * 5) % 3));
      m4.compose(ps, q, sc);
      trees.setMatrixAt(i, m4);
    }
    trees.instanceMatrix.needsUpdate = true;
  }
  group.add(trees);

  const lightPts = new Float32Array(10 * 3);
  for (let i = 0; i < 10; i++) {
    const a = -0.6 + i * 0.13;
    lightPts[i * 3] = Math.cos(a) * 55;
    lightPts[i * 3 + 1] = 0.6 + ((i * 11) % 4) * 0.5;
    lightPts[i * 3 + 2] = Math.sin(a) * 55;
  }
  const villageGeo = new THREE.BufferGeometry();
  villageGeo.setAttribute('position', new THREE.BufferAttribute(lightPts, 3));
  const village = new THREE.Points(
    villageGeo,
    new THREE.PointsMaterial({
      color: 0xffb066,
      size: 0.5,
      map: softSprite(),
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      fog: false,
    }),
  );
  group.add(village);

  const sun = new THREE.Sprite(
    new THREE.SpriteMaterial({ color: 0xffb066, map: softSprite(), transparent: true, opacity: 0.85, fog: false, depthWrite: false }),
  );
  sun.position.set(-62, 3.5, -48);
  sun.scale.set(10, 10, 1);
  group.add(sun);

  // -- fence + hay bales ------------------------------------------------------------------
  for (let i = 0; i < 9; i++) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.95, 0.09), M.wood);
    post.position.set(-8 + i * 2, 0.47, 10);
    post.castShadow = true;
    group.add(post);
  }
  for (const y of [0.5, 0.78]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(16, 0.06, 0.05), M.wood);
    rail.position.set(0, y, 10);
    group.add(rail);
  }
  for (const [x, z, rot] of [
    [-6, 4.5, 0.3],
    [-4.7, 5.2, 1.2],
    [5.5, -3.5, 0.8],
  ] as const) {
    const bale = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 1.1, 14), M.straw);
    bale.rotation.z = Math.PI / 2;
    bale.rotation.y = rot;
    bale.position.set(x, 0.62, z);
    bale.castShadow = true;
    group.add(bale);
  }

  // -- snowfall: one Points system, recycled, sway + wind --------------------------------
  const FLAKES = 1600;
  const fpos = new Float32Array(FLAKES * 3);
  const fspeed = new Float32Array(FLAKES);
  const fphase = new Float32Array(FLAKES);
  for (let i = 0; i < FLAKES; i++) {
    fpos[i * 3] = (Math.random() - 0.5) * 44;
    fpos[i * 3 + 1] = Math.random() * 12;
    fpos[i * 3 + 2] = (Math.random() - 0.5) * 44;
    fspeed[i] = 0.5 + Math.random() * 0.9;
    fphase[i] = Math.random() * Math.PI * 2;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(fpos, 3));
  const snowPts = new THREE.Points(
    snowGeo,
    new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.07,
      map: softSprite(),
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    }),
  );
  group.add(snowPts);
  snowPts.frustumCulled = false; // positions change every frame; a stale sphere culls flakes

  // -- light rig -------------------------------------------------------------------------
  const hemi = new THREE.HemisphereLight(0x35406b, 0x20242c, 0.35);
  group.add(hemi);
  const dusk = new THREE.DirectionalLight(0xff9a5a, 1.5);
  dusk.position.set(-24, 7, -18);
  dusk.castShadow = true;
  dusk.shadow.mapSize.set(2048, 2048);
  dusk.shadow.bias = -0.0004;
  dusk.shadow.normalBias = 0.03;
  dusk.shadow.camera.left = -14;
  dusk.shadow.camera.right = 14;
  dusk.shadow.camera.top = 14;
  dusk.shadow.camera.bottom = -14;
  dusk.shadow.camera.near = 1;
  dusk.shadow.camera.far = 60;
  group.add(dusk, dusk.target);

  // -- props + selection ------------------------------------------------------------------
  const propRoot = new THREE.Group();
  group.add(propRoot);
  const selRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.7, 0.03, 8, 32),
    new THREE.MeshBasicMaterial({ color: 0xffc400, toneMapped: false }),
  );
  selRing.rotation.x = Math.PI / 2;
  selRing.position.y = 0.03;
  selRing.visible = false;
  group.add(selRing);
  let ghostObj: THREE.Object3D | null = null;
  const ghostRoot = new THREE.Group();
  group.add(ghostRoot);

  function syncProps(props: PropSpec[], shells: ShellSpec[]): void {
    propRoot.clear();
    for (const p of props) propRoot.add(buildPropMesh(p, shells, false));
  }

  function select(id: number | null): void {
    selRing.visible = id !== null;
    if (id === null) return;
    const p = propRoot.children.find((c) => c.userData.propId === id);
    if (p) selRing.position.set(p.position.x, 0.03, p.position.z);
  }

  function setGhost(obj: THREE.Object3D | null): void {
    ghostRoot.clear();
    ghostObj = obj;
    if (obj) ghostRoot.add(obj);
  }

  // -- fuse segments, wire ghost, GO plinth ---------------------------------------------
  const FUSE_HEX: Record<FuseColor, number> = { green: 0x2e8b3a, yellow: 0xd8b62a, pink: 0xc24a3a };
  const segRoot = new THREE.Group();
  group.add(segRoot);
  let lastChain: FuseLink[] = [];
  const segRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.12, 0.02, 8, 20),
    new THREE.MeshBasicMaterial({ color: 0xffc400, toneMapped: false }),
  );
  segRing.rotation.x = Math.PI / 2;
  segRing.visible = false;
  group.add(segRing);

  function syncChain(props: PropSpec[], chain: FuseLink[]): void {
    lastChain = chain;
    segRoot.clear();
    segMids.length = 0;
    chain.forEach((l, i) => {
      const a = props.find((p) => p.id === l.from);
      const b = props.find((p) => p.id === l.to);
      if (!a || !b) return;
      segMids.push([(a.x + b.x) / 2, (a.z + b.z) / 2]);
      const ay = a.kind === 'lantern' ? 0.8 : 0.35;
      const by = b.kind === 'lantern' ? 0.8 : 0.35;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(a.x, ay, a.z),
        new THREE.Vector3((a.x + b.x) / 2, 0.06, (a.z + b.z) / 2),
        new THREE.Vector3(b.x, by, b.z),
      ]);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 16, 0.02, 6),
        new THREE.MeshStandardMaterial({ color: FUSE_HEX[l.color], roughness: 0.8 }),
      );
      tube.userData.linkIndex = i;
      tube.userData.segTube = true; // tubes pass through taps; the seconds tag is the handle
      segRoot.add(tube);
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 48;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = 'rgba(12,14,10,.85)';
        ctx.fillRect(0, 0, 128, 48);
        ctx.strokeStyle = '#9fe870';
        ctx.strokeRect(1, 1, 126, 46);
        ctx.fillStyle = '#9fe870';
        ctx.font = '700 22px Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(linkSeconds(l).toFixed(1) + 's', 64, 32);
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, toneMapped: false, depthWrite: false }));
      tag.position.set((a.x + b.x) / 2, 0.3, (a.z + b.z) / 2);
      tag.scale.set(0.24, 0.09, 1);
      tag.userData.linkIndex = i;
      tag.raycast = (): void => {}; // the seconds tag is a readout, not a handle: timeline bars edit segments
      segRoot.add(tag);
    });
  }

  const segMids: Array<[number, number]> = [];
  function selectLink(index: number | null): void {
    segRing.visible = index !== null && index >= 0 && index < segMids.length;
    if (!segRing.visible) return;
    const m = segMids[index ?? 0];
    if (m) segRing.position.set(m[0], 0.12, m[1]);
  }

  const wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const wireLine = new THREE.Line(wireGeo, new THREE.LineBasicMaterial({ color: 0xffc400, toneMapped: false }));
  wireLine.visible = false;
  wireLine.frustumCulled = false;
  group.add(wireLine);
  function setWire(from: { x: number; z: number } | null, to: { x: number; z: number } | null): void {
    if (from === null || to === null) {
      wireLine.visible = false;
      return;
    }
    wireLine.visible = true;
    const pos = wireGeo.getAttribute('position');
    pos.setXYZ(0, from.x, 0.4, from.z);
    pos.setXYZ(1, to.x, 0.06, to.z);
    pos.needsUpdate = true;
    wireGeo.computeBoundingSphere();
  }

  // GO plinth: the diegetic red glass button on a wooden box
  const goRoot = new THREE.Group();
  const ped = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.4), M.wood);
  ped.position.y = 0.25;
  ped.castShadow = true;
  goRoot.add(ped);
  const goBtn = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xd95a4a, emissive: 0x8e2a20, emissiveIntensity: 0.6, roughness: 0.25 }),
  );
  goBtn.position.y = 0.53;
  goBtn.userData.goButton = true;
  goRoot.add(goBtn);
  goRoot.position.set(3.5, 0, 3.5);
  group.add(goRoot);

  // night for the show: dim the dusk rig, keep the lantern and village warm
  function setNight(on: boolean): void {
    hemi.intensity = on ? 0.12 : 0.35;
    dusk.intensity = on ? 0.5 : 1.5;
    (sun.material as THREE.SpriteMaterial).opacity = on ? 0.25 : 0.85;
    (village.material as THREE.PointsMaterial).opacity = on ? 1 : 0.9;
  }

  // -- raycast ----------------------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function raycast(cx: number, cy: number, canvas: HTMLCanvasElement): FieldHit | null {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    camera.updateMatrixWorld(); // a tap can arrive before the first field frame; never ray a stale matrix
    group.updateMatrixWorld(true); // same for props/segs added since the last render
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects([propRoot, segRoot, goRoot, ground], true);
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      let skip = false;
      while (o !== null) {
        if (o.userData.segTube === true) {
          skip = true;
          break;
        }
        if (o.userData.linkIndex !== undefined) {
          return { kind: 'link', linkIndex: o.userData.linkIndex as number, propId: null, x: h.point.x, z: h.point.z };
        }
        if (o.userData.goButton !== undefined) {
          return { kind: 'go', propId: null, linkIndex: null, x: h.point.x, z: h.point.z };
        }
        if (o.userData.propId !== undefined) {
          return { kind: 'prop', propId: o.userData.propId as number, linkIndex: null, x: h.point.x, z: h.point.z };
        }
        o = o.parent;
      }
      if (skip) continue;
      if (h.object === ground) return { kind: 'ground', propId: null, linkIndex: null, x: h.point.x, z: h.point.z };
    }
    return null;
  }

  // -- camera ------------------------------------------------------------------------------
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 220);
  camera.position.set(7, 4.5, 10);
  const controls = new OrbitControls(camera, dom);
  controls.target.set(0, 0.8, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  // pan is how people actually move around a field: right-drag / two-finger,
  // and the target stays inside the field so nobody gets lost over the trees
  controls.enablePan = true;
  controls.screenSpacePanning = true;
  controls.minDistance = 5;
  controls.maxDistance = 28;
  controls.minPolarAngle = 0.95;
  controls.maxPolarAngle = 1.42;

  let t = 0;
  function update(dt: number): void {
    t += dt;
    controls.target.x = Math.max(-14, Math.min(14, controls.target.x));
    controls.target.z = Math.max(-14, Math.min(14, controls.target.z));
    controls.target.y = Math.max(0, Math.min(8, controls.target.y));
    const pos = snowGeo.getAttribute('position');
    for (let i = 0; i < FLAKES; i++) {
      let y = pos.getY(i) - fspeed[i]! * dt;
      let x = pos.getX(i) + (0.25 + Math.sin(t * 0.7 + fphase[i]!) * 0.18) * dt;
      const z = pos.getZ(i) + Math.sin(t * 0.5 + fphase[i]!) * 0.1 * dt;
      if (y < 0) {
        y = 12;
        x = (Math.random() - 0.5) * 44;
        pos.setZ(i, (Math.random() - 0.5) * 44);
      }
      if (x > 22) x -= 44;
      pos.setX(i, x);
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
  }

  return {
    group,
    camera,
    controls,
    update,
    raycast,
    syncProps,
    syncChain,
    select,
    selectLink,
    setGhost,
    setWire,
    setNight,
    makeRackGhost: (caliber: Caliber) =>
      buildPropMesh({ id: -1, kind: 'rack', caliber, x: 0, z: 0, shellIds: [] }, [], true),
    makeStakeGhost: (caliber: Caliber) =>
      buildPropMesh({ id: -1, kind: 'stake', caliber, x: 0, z: 0, shellIds: [] }, [], true),
    makeLanternGhost: () => buildPropMesh({ id: -1, kind: 'lantern', caliber: 4, x: 0, z: 0, shellIds: [] }, [], true),
    makeShellGhost: (shell: ShellSpec) => {
      const g = new THREE.Group();
      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(shellRadius(shell.caliber), 18, 12),
        new THREE.MeshStandardMaterial({ color: 0xb08a58, roughness: 0.9, transparent: true, opacity: 0.45, depthWrite: false }),
      );
      ball.position.y = shellRadius(shell.caliber);
      g.add(ball);
      return g;
    },
  };
}