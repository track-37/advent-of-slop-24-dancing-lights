// Day 24 — the show: pooled spark/smoke particles, shell rockets, per-pattern bursts
// (trails, crossette splits, multibreak), burst light pool, chain-spark race and a
// cinematic shot list cut on burst flashes. Everything scales from the chain plan.
import * as THREE from 'three';
import {
  PATTERNS,
  apexMeters,
  fuseSeconds,
  starLayout,
  zoneOf,
  type ChainPlan,
  type FuseLink,
  type PropSpec,
  type ShellSpec,
} from './state';
import { sfxBoom, sfxCrackle, sfxHiss, sfxThud, sfxWhoosh, windOff, windOn } from './audio';

const SPARK_MAX = 5000;
const SMOKE_MAX = 700;

interface Pool {
  cap: number;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  vz: Float32Array;
  life: Float32Array;
  max: Float32Array;
  size: Float32Array;
  grow: Float32Array;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  wr: Float32Array; // white-hot birth colour: the star cools to r,g,b
  wg: Float32Array;
  wb: Float32Array;
  drag: Float32Array;
  grav: Float32Array;
  flick: Float32Array;
  split: Float32Array; // >0: split into a cross at this age fraction
  trail: Float32Array; // >0: emit trail sparks
  soft: Float32Array; // >0: alpha fades from birth (smoke), not only at the end
  dl: Float32Array; // seconds to stay invisible (smoke appears after the flash)
  cr: Float32Array;
  cg: Float32Array;
  cb: Float32Array;
  cursor: number;
  points: THREE.Points;
  aPos: THREE.BufferAttribute;
  aCol: THREE.BufferAttribute;
  aSize: THREE.BufferAttribute;
  aAlpha: THREE.BufferAttribute;
}

function makePool(cap: number, additive: boolean): Pool {
  const f = (): Float32Array => new Float32Array(cap);
  const p: Pool = {
    cap,
    x: f(), y: f(), z: f(), vx: f(), vy: f(), vz: f(), life: f(), max: f(), size: f(), grow: f(),
    r: f(), g: f(), b: f(), wr: f(), wg: f(), wb: f(), drag: f(), grav: f(), flick: f(), split: f(), trail: f(), soft: f(), dl: f(),
    cr: f(), cg: f(), cb: f(), cursor: 0,
    points: null as unknown as THREE.Points,
    aPos: null as unknown as THREE.BufferAttribute,
    aCol: null as unknown as THREE.BufferAttribute,
    aSize: null as unknown as THREE.BufferAttribute,
    aAlpha: null as unknown as THREE.BufferAttribute,
  };
  const geo = new THREE.BufferGeometry();
  p.aPos = new THREE.BufferAttribute(new Float32Array(cap * 3), 3);
  p.aCol = new THREE.BufferAttribute(new Float32Array(cap * 3), 3);
  p.aSize = new THREE.BufferAttribute(new Float32Array(cap), 1);
  p.aAlpha = new THREE.BufferAttribute(new Float32Array(cap), 1);
  geo.setAttribute('position', p.aPos);
  geo.setAttribute('aColor', p.aCol);
  geo.setAttribute('aSize', p.aSize);
  geo.setAttribute('aAlpha', p.aAlpha);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 600 } },
    vertexShader: `
      uniform float uScale;
      attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
      varying float vA; varying vec3 vC;
      void main() {
        vC = aColor; vA = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * (uScale / max(0.1, -mv.z));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vA; varying vec3 vC;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float m = smoothstep(0.5, 0.06, length(d));
        if (m * vA < 0.01) discard;
        gl_FragColor = vec4(vC, m * vA);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  p.points = new THREE.Points(geo, mat);
  p.points.frustumCulled = false;
  return p;
}

function spawn(p: Pool, o: {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  life: number; size: number; color: THREE.Color; drag?: number; grav?: number;
  grow?: number; flick?: number; split?: number; trail?: number; soft?: number; delay?: number;
}): void {
  const i = p.cursor;
  p.cursor = (p.cursor + 1) % p.cap;
  p.x[i] = o.x; p.y[i] = o.y; p.z[i] = o.z;
  p.vx[i] = o.vx; p.vy[i] = o.vy; p.vz[i] = o.vz;
  p.life[i] = o.life; p.max[i] = o.life;
  p.size[i] = o.size; p.grow[i] = o.grow ?? 0;
  p.r[i] = o.color.r; p.g[i] = o.color.g; p.b[i] = o.color.b;
  // white-hot birth: a real star starts incandescent and cools into its salt
  // colour; with HDR intensity the ACES roll-off makes the core read white
  p.wr[i] = o.color.r + (1 - o.color.r) * 0.35;
  p.wg[i] = o.color.g + (1 - o.color.g) * 0.35;
  p.wb[i] = o.color.b + (1 - o.color.b) * 0.35;
  p.cr[i] = o.color.r; p.cg[i] = o.color.g; p.cb[i] = o.color.b;
  p.drag[i] = o.drag ?? 0.985;
  p.grav[i] = o.grav ?? 0;
  p.flick[i] = o.flick ?? 0;
  p.split[i] = o.split ?? 0;
  p.trail[i] = o.trail ?? 0;
  p.soft[i] = o.soft ?? 0;
  p.dl[i] = o.delay ?? 0;
}

function updatePool(p: Pool, dt: number, time: number): void {
  const pos = p.aPos.array as Float32Array;
  const col = p.aCol.array as Float32Array;
  const siz = p.aSize.array as Float32Array;
  const alp = p.aAlpha.array as Float32Array;
  for (let i = 0; i < p.cap; i++) {
    const life0 = p.life[i] ?? 0;
    if (life0 <= 0) {
      alp[i] = 0;
      siz[i] = 0;
      continue;
    }
    const life = life0 - dt;
    p.life[i] = life;
    const mx = p.max[i] ?? 0;
    const age = mx - life;
    p.vy[i] = (p.vy[i] ?? 0) - (p.grav[i] ?? 0) * dt;
    const d = Math.pow(p.drag[i] ?? 0.985, dt * 60);
    p.vx[i] = (p.vx[i] ?? 0) * d;
    p.vy[i] = (p.vy[i] ?? 0) * d;
    p.vz[i] = (p.vz[i] ?? 0) * d;
    p.x[i] = (p.x[i] ?? 0) + (p.vx[i] ?? 0) * dt;
    p.y[i] = (p.y[i] ?? 0) + (p.vy[i] ?? 0) * dt;
    p.z[i] = (p.z[i] ?? 0) + (p.vz[i] ?? 0) * dt;
    p.size[i] = (p.size[i] ?? 0) + (p.grow[i] ?? 0) * dt;
    const u = Math.max(0, life / Math.max(0.001, mx));
    let a = u < 0.25 ? u / 0.25 : 1;
    if ((p.soft[i] ?? 0) > 0) a *= u; // smoke thins from birth
    if ((p.dl[i] ?? 0) > age) a = 0; // smoke appears only after the flash has passed
    if ((p.flick[i] ?? 0) > 0) a *= 0.72 + 0.28 * Math.sin(time * 34 + i * 1.7);
    const px = p.x[i] ?? 0;
    const py = p.y[i] ?? 0;
    const pz = p.z[i] ?? 0;
    pos[i * 3] = px;
    pos[i * 3 + 1] = py;
    pos[i * 3 + 2] = pz;
    if ((p.soft[i] ?? 0) > 0) {
      // smoke keeps its flat grey: it must never flash white-hot
      col[i * 3] = p.r[i] ?? 0;
      col[i * 3 + 1] = p.g[i] ?? 0;
      col[i * 3 + 2] = p.b[i] ?? 0;
    } else {
      // cool from white-hot birth into the salt colour, HDR -> ACES roll-off
      const f = Math.min(1, age / 0.35);
      const ir = 1.5 + 1.5 * (1 - f);
      col[i * 3] = ((p.wr[i] ?? 1) + ((p.r[i] ?? 0) - (p.wr[i] ?? 1)) * f) * ir;
      col[i * 3 + 1] = ((p.wg[i] ?? 1) + ((p.g[i] ?? 0) - (p.wg[i] ?? 1)) * f) * ir;
      col[i * 3 + 2] = ((p.wb[i] ?? 1) + ((p.b[i] ?? 0) - (p.wb[i] ?? 1)) * f) * ir;
    }
    const sz = p.size[i] ?? 0;
    siz[i] = sz;
    alp[i] = a;
    // crossette split mid-flight
    const split = p.split[i] ?? 0;
    if (split > 0 && age >= split * mx) {
      p.life[i] = 0;
      const c = new THREE.Color(p.cr[i] ?? 0, p.cg[i] ?? 0, p.cb[i] ?? 0);
      for (let k = 0; k < 4; k++) {
        const ang = (k * Math.PI) / 2 + Math.PI / 4;
        spawn(p, {
          x: px, y: py, z: pz,
          vx: Math.cos(ang) * 5, vy: Math.sin(ang) * 5, vz: (k % 2 === 0 ? 1 : -1) * 1.5,
          life: 0.7, size: sz * 0.7, color: c, flick: 1,
        });
      }
    }
  }
  p.aPos.needsUpdate = true;
  p.aCol.needsUpdate = true;
  p.aSize.needsUpdate = true;
  p.aAlpha.needsUpdate = true;
}

interface Rocket {
  propId: number;
  shellId: number;
  k: number; // position in a rack volley
  from: THREE.Vector3;
  t0: number;
  tFuse: number;
  alt: number;
  done: boolean;
}

export interface ShowHandle {
  update(dt: number): void;
  camera: THREE.PerspectiveCamera;
  dispose(): void;
  time(): number;
  bursts(): number;
  dbg(): { t: number; shot: number; cut: number; cam: [number, number, number]; fwd: [number, number, number]; burst: [number, number, number] };
  burstTimes(): number[];
  freeze(on: boolean): void;
  alive(): number;
  shellsLaunched(): number;
  frame(): { fov: number; ground: number; top: number };
  maxStarNdc(): number;
}

export function startShow(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  plan: ChainPlan,
  props: PropSpec[],
  shells: ShellSpec[],
  chain: FuseLink[],
  onEnd: () => void,
): ShowHandle {
  const sparks = makePool(SPARK_MAX, true);
  const smoke = makePool(SMOKE_MAX, false);
  scene.add(sparks.points, smoke.points);

  const lights: THREE.PointLight[] = [];
  for (let i = 0; i < 5; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 90, 2);
    lights.push(l);
    scene.add(l);
  }

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
  const litProps = plan.order
    .map((id) => props.find((q) => q.id === id))
    .filter((p): p is PropSpec => p !== undefined && p.shellIds.length > 0);

  const showAlt = (s: ShellSpec): number => 10 + apexMeters(s.caliber, s.powderG) * 0.08;

  // -- one static wide shot for the whole show ---------------------------------------
  // Framing contract: the field (ground at the show's centroid) sits in the
  // bottom 10% of the frame, and the top edge lands on the highest a star can
  // get — burst altitude plus its ballistic rise — above the highest-reaching
  // burst point. Those two constraints fix the vertical fov: theta = (aB-aA)/0.9.
  const center = new THREE.Vector3();
  for (const p of litProps) center.add(new THREE.Vector3(p.x, 0, p.z));
  center.multiplyScalar(1 / Math.max(1, litProps.length));
  // ballistic star rise, integrating the same drag/gravity the sim uses
  const starRise = (s: ShellSpec): number => {
    const pat = PATTERNS[s.pattern];
    let v = 6 + s.caliber * 1.3;
    const g = (pat.life ?? 1) > 2 ? 1.7 : 3.2;
    const dt = 1 / 60;
    let y = 0;
    for (let i = 0; i < 900 && v > 0; i++) {
      v -= g * dt;
      v *= 0.975;
      y += v * dt;
    }
    return y;
  };
  let topY = 0;
  let topX = center.x;
  let topZ = center.z;
  for (const p of litProps) {
    for (const sid of p.shellIds) {
      const s = shells.find((sh) => sh.id === sid);
      if (s === undefined) continue;
      const y = showAlt(s) + starRise(s);
      if (y > topY) {
        topY = y;
        topX = p.x;
        topZ = p.z;
      }
    }
  }
  if (topY === 0) topY = 16;
  const CAM_H = 2.0;
  const CAM_D = 26;
  // sparkle headroom: the star sprites and their crackle sit above the apex
  // point itself, so the frame tops out a touch higher than the math
  const SPARKLE = 1.0;
  camera.position.set(center.x, CAM_H, center.z + CAM_D);
  const aA = Math.atan(-CAM_H / CAM_D); // ground at the centroid -> 10% up from the bottom
  // every shell's star-apex must fit under the top edge, not just the highest
  // column: a same-altitude burst nearer the camera projects higher
  let aB = -Infinity;
  for (const p of litProps) {
    for (const sid of p.shellIds) {
      const s = shells.find((sh) => sh.id === sid);
      if (s === undefined) continue;
      const y = showAlt(s) + starRise(s) + SPARKLE;
      // stars spread toward the camera as they climb, shrinking their
      // horizontal distance: anchor at a closer distance than the column
      const dBs = Math.max(4, Math.hypot(p.x - center.x, p.z - center.z - CAM_D) - 2.0);
      const el = Math.atan((y - CAM_H) / dBs);
      if (el > aB) {
        aB = el;
        topY = y;
        topX = p.x;
        topZ = p.z;
      }
    }
  }
  if (!Number.isFinite(aB)) aB = Math.atan((topY - CAM_H) / Math.max(4, CAM_D));
  const fov = Math.max(45, Math.min(78, (((aB - aA) * 180) / Math.PI) / 0.9));
  camera.fov = fov;
  camera.updateProjectionMatrix();
  const lookElev = aA + (0.4 * fov * Math.PI) / 180;
  camera.lookAt(
    center.x,
    CAM_H + Math.sin(lookElev) * 10,
    center.z + CAM_D - Math.cos(lookElev) * 10,
  );
  // self-check: ground at NDC -0.8; the true star apex (margin excluded)
  // must land below the top edge, with sparkle headroom left over
  camera.updateMatrixWorld();
  const ndcA = center.clone().project(camera);
  const ndcB = new THREE.Vector3(topX, topY - SPARKLE, topZ).project(camera);
  const frameNdc = { fov: +fov.toFixed(1), ground: +ndcA.y.toFixed(2), top: +ndcB.y.toFixed(2) };

  // -- chain spark race ----------------------------------------------------------------
  interface Racer {
    curve: THREE.CatmullRomCurve3;
    t0: number;
    t1: number;
  }
  const racers: Racer[] = [];
  for (const l of chain) {
    const a = props.find((q) => q.id === l.from);
    const b = props.find((q) => q.id === l.to);
    if (!a || !b) continue;
    const t0 = plan.ignite.get(a.id) ?? 0;
    const t1 = plan.ignite.get(b.id) ?? t0 + 1;
    const ay = a.kind === 'lantern' ? 0.8 : 0.35;
    const by = b.kind === 'lantern' ? 0.8 : 0.35;
    racers.push({
      curve: new THREE.CatmullRomCurve3([
        new THREE.Vector3(a.x, ay, a.z),
        new THREE.Vector3((a.x + b.x) / 2, 0.06, (a.z + b.z) / 2),
        new THREE.Vector3(b.x, by, b.z),
      ]),
      t0,
      t1,
    });
  }

  // -- runtime state --------------------------------------------------------------------
  const rockets: Rocket[] = [];
  const launched = new Set<number>();
  const burstCount = new Map<number, number>();
  let launchedShells = 0;
  let t = 0;
  let frozen = false;
  const lastBurst = { x: 0, y: 0, z: 0 };
  let ended = false;
  let hissDone = false;
  let frame = 0;
  windOn();
  sfxHiss(1.4);

  const tmpColor = new THREE.Color();

  function burstAt(x: number, y: number, z: number, s: ShellSpec, scale: number): void {
    lastBurst.x = x;
    lastBurst.y = y;
    lastBurst.z = z;
    // no clay base -> the gases leak out the bottom: a weak, low break with extra smoke
    if (!s.hasClay) scale *= 0.65;
    const pat = PATTERNS[s.pattern];
    const layout = starLayout(s.pattern, Math.round(pat.stars * scale));
    const speed = (6 + s.caliber * 1.3) * scale;
    layout.forEach((lp, i) => {
      const zone = zoneOf(i, layout.length, pat.zones);
      tmpColor.set(s.zoneColors[zone] ?? '#ff2a1a');
      // per the shell grammar: peonies are many small tailless stars, palms are
      // few big comets, brocade/kamuro burn long with heavy trails and weep
      const lifeK = pat.life ?? 1;
      const sizeK = pat.size ?? 1;
      spawn(sparks, {
        x, y, z,
        vx: lp[0] * speed, vy: lp[1] * speed, vz: lp[2] * speed,
        life: (1.1 + Math.random() * 0.6) * lifeK,
        size: (0.26 + scale * 0.13) * sizeK,
        color: tmpColor,
        drag: 0.975,
        grav: lifeK > 2 ? 1.7 : 3.2,
        flick: 1,
        trail: (pat.tail ?? 0) > 0 ? 1 : 0,
        split: pat.splits ? 0.55 : 0,
      });
    });
    // burst flash: a white-hot core for a few frames; the point light does the rest
    spawn(sparks, { x, y, z, vx: 0, vy: 0, vz: 0, life: 0.1, size: 2.4 * scale, color: new THREE.Color(5, 5, 5), drag: 1, grav: 0 });
    spawn(sparks, { x, y, z, vx: 0, vy: 0, vz: 0, life: 0.16, size: 3.4 * scale, color: tmpColor.clone().multiplyScalar(4), drag: 1, grav: 0 });
    // smoke: one thin plume, appearing after the flash — not six grey balls
    const smokePuffs = s.hasClay ? 8 : 12;
    for (let i = 0; i < smokePuffs; i++) {
      const a = (i / smokePuffs) * Math.PI * 2;
      spawn(smoke, {
        x: x + Math.cos(a) * 0.4, y: y + Math.sin(a) * 0.2, z: z + Math.sin(a) * 0.4,
        vx: Math.cos(a) * 0.25, vy: 0.35, vz: Math.sin(a) * 0.25,
        life: 3 + Math.random() * 1.5, size: 1.5, color: new THREE.Color(0x474d54),
        grow: 1.1, drag: 0.96, soft: 1, delay: s.hasClay ? 0.9 : 0.5,
      });
    }
    const light = lights.reduce((best, l) => (l.intensity < best.intensity ? l : best), lights[0]!);
    light.position.set(x, y, z);
    light.intensity = 1500 * scale;
    light.color.set(s.zoneColors[0] ?? '#ffffff');
    const dist = camera.position.distanceTo(new THREE.Vector3(x, y, z));
    sfxBoom(dist, 0.7 + scale * 0.5);
    if (pat.trails || pat.splits) sfxCrackle(dist);
    if (pat.breaks > 1) {
      for (let k = 1; k < pat.breaks; k++) {
        const bt = t + k * 0.45;
        const bx = x + (k % 2 === 0 ? 2.5 : -2.5);
        const by2 = y + k * 1.2;
        window.setTimeout(() => {
          if (!ended) burstAt(bx, by2, z + (k % 2) * 1.5, s, 0.5);
        }, k * 450);
      }
    }
  }

  function launch(p: PropSpec): void {
    // a rack is a volley: every seated tube fires, staggered a breath apart so
    // the bursts read as separate explosions leaving separate mortars
    p.shellIds.forEach((sid, k) => {
      const s = shells.find((sh) => sh.id === sid);
      if (!s) return;
      const alt = showAlt(s);
      const tFuse = fuseSeconds(s.fuseColor, s.fuseFt);
      const ox = p.kind === 'rack' ? -0.3 + k * 0.3 : 0;
      const x0 = p.x + ox;
      rockets.push({
        propId: p.id,
        shellId: sid,
        k,
        from: new THREE.Vector3(x0, 0.6, p.z),
        t0: t + k * 0.18,
        tFuse,
        alt: s.burstCharge ? alt : 6,
        done: false,
      });
      launchedShells += 1;
      sfxWhoosh();
      // muzzle flash + smoke
      for (let i = 0; i < 8; i++) {
        spawn(sparks, {
          x: x0, y: 0.7, z: p.z,
          vx: (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 3, vz: (Math.random() - 0.5) * 3,
          life: 0.35, size: 0.5, color: new THREE.Color(0xffc46a),
        });
      }
      for (let i = 0; i < 4; i++) {
        spawn(smoke, {
          x: x0, y: 0.5, z: p.z,
          vx: (Math.random() - 0.5) * 0.8, vy: 0.8, vz: (Math.random() - 0.5) * 0.8,
          life: 2.5, size: 1.4, color: new THREE.Color(0x8a8f96), grow: 1.2, soft: 1,
        });
      }
    });
  }

  function update(dt: number): void {
    if (frozen) return; // probe freeze: hold the frame so the shutter can catch a burst
    t += dt;
    frame++;
    // chain sparks race the fuses
    for (const r of racers) {
      if (t < r.t0 || t > r.t1) continue;
      const u = (t - r.t0) / Math.max(0.01, r.t1 - r.t0);
      const pnt = r.curve.getPoint(u);
      spawn(sparks, {
        x: pnt.x, y: pnt.y + 0.03, z: pnt.z,
        vx: 0, vy: 0.4, vz: 0, life: 0.25, size: 0.35, color: new THREE.Color(0xffd27a),
      });
    }
    // launches
    for (const p of litProps) {
      if (launched.has(p.id)) continue;
      const ig = plan.ignite.get(p.id) ?? 0;
      if (t >= ig) {
        launched.add(p.id);
        launch(p);
      }
    }
    // rockets climb, then burst
    for (const r of rockets) {
      if (r.done) continue;
      const u = (t - r.t0) / Math.max(0.1, r.tFuse);
      if (u >= 1) {
        r.done = true;
        const p = props.find((q) => q.id === r.propId);
        const s = shells.find((sh) => sh.id === r.shellId);
        if (p && s) {
          if (s.burstCharge) {
            burstCount.set(p.id, (burstCount.get(p.id) ?? 0) + 1);
            burstAt(r.from.x, r.alt, r.from.z, s, 1);
          } else {
            // dud: thud + grey puff, comic and brief
            sfxThud();
            for (let i = 0; i < 14; i++) {
              spawn(smoke, {
                x: r.from.x, y: 0.6, z: r.from.z,
                vx: (Math.random() - 0.5) * 1.6, vy: 0.9 + Math.random(), vz: (Math.random() - 0.5) * 1.6,
                life: 2.6, size: 1.6, color: new THREE.Color(0x6f747a), grow: 1.4, soft: 1,
              });
            }
          }
        }
        continue;
      }
      const y = r.from.y + r.alt * (u * (2 - u));
      const x = r.from.x + Math.sin(u * 9) * 0.15;
      const z = r.from.z + Math.cos(u * 7) * 0.15;
      spawn(sparks, {
        x, y: y - 0.3, z,
        vx: 0, vy: -1.5, vz: 0, life: 0.4, size: 0.4, color: new THREE.Color(0xffb066),
      });
      spawn(sparks, {
        x, y, z, vx: 0, vy: 0, vz: 0, life: 0.12, size: 0.9, color: new THREE.Color(0xfff970),
      });
    }
    // trails from burning stars
    if (frame % 2 === 0) {
      for (let i = 0; i < SPARK_MAX; i += 4) {
        if ((sparks.trail[i] ?? 0) > 0 && (sparks.life[i] ?? 0) > 0.25) {
          spawn(sparks, {
            x: sparks.x[i]!, y: sparks.y[i]!, z: sparks.z[i]!,
            vx: sparks.vx[i]! * 0.12, vy: sparks.vy[i]! * 0.12, vz: sparks.vz[i]! * 0.12,
            life: 0.65, size: (sparks.size[i] ?? 0.3) * 0.6,
            color: tmpColor.setRGB((sparks.r[i] ?? 0) * 0.55, (sparks.g[i] ?? 0) * 0.55, (sparks.b[i] ?? 0) * 0.55),
            drag: 0.95, grav: 1.2, flick: 0.5,
          });
        }
      }
    }
    updatePool(sparks, dt, t);
    updatePool(smoke, dt, t);
    for (const l of lights) l.intensity *= Math.exp(-dt * 3.2);
    // the camera is one static wide shot for the whole show: no cuts, no moves
    const h = renderer.domElement.height;
    (sparks.points.material as THREE.ShaderMaterial).uniforms.uScale!.value =
      h / (2 * Math.tan((camera.fov * Math.PI) / 360));
    (smoke.points.material as THREE.ShaderMaterial).uniforms.uScale!.value =
      h / (2 * Math.tan((camera.fov * Math.PI) / 360));
    if (!ended && t > plan.total + 4) {
      ended = true;
      windOff();
      onEnd();
    }
  }

  function dispose(): void {
    ended = true;
    windOff();
    scene.remove(sparks.points, smoke.points);
    for (const l of lights) scene.remove(l);
    sparks.points.geometry.dispose();
    smoke.points.geometry.dispose();
    (sparks.points.material as THREE.Material).dispose();
    (smoke.points.material as THREE.Material).dispose();
  }

  return {
    update,
    camera,
    dispose,
    time: () => t,
    bursts: () => burstCount.size,
    dbg: () => ({
      t: +t.toFixed(2),
      shot: 0,
      cut: -1,
      cam: camera.position.toArray() as [number, number, number],
      fwd: camera.getWorldDirection(new THREE.Vector3()).toArray() as [number, number, number],
      burst: [lastBurst.x, lastBurst.y, lastBurst.z] as [number, number, number],
    }),
    burstTimes: () => rockets.map((r) => r.t0 + r.tFuse),
    freeze: (on: boolean) => {
      frozen = on;
    },
    alive: () => {
      let n = 0;
      for (let i = 0; i < SPARK_MAX; i++) if ((sparks.life[i] ?? 0) > 0) n++;
      return n;
    },
    shellsLaunched: () => launchedShells,
    frame: () => frameNdc,
    maxStarNdc: () => {
      let m = -Infinity;
      const v = new THREE.Vector3();
      for (let i = 0; i < SPARK_MAX; i++) {
        if ((sparks.life[i] ?? 0) <= 0) continue;
        v.set(sparks.x[i] ?? 0, sparks.y[i] ?? 0, sparks.z[i] ?? 0).project(camera);
        if (v.y > m) m = v.y;
      }
      return +m.toFixed(2);
    },
  };
}