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
  drag: Float32Array;
  grav: Float32Array;
  flick: Float32Array;
  split: Float32Array; // >0: split into a cross at this age fraction
  trail: Float32Array; // >0: emit trail sparks
  soft: Float32Array; // >0: alpha fades from birth (smoke), not only at the end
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
    r: f(), g: f(), b: f(), drag: f(), grav: f(), flick: f(), split: f(), trail: f(), soft: f(),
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
  grow?: number; flick?: number; split?: number; trail?: number; soft?: number;
}): void {
  const i = p.cursor;
  p.cursor = (p.cursor + 1) % p.cap;
  p.x[i] = o.x; p.y[i] = o.y; p.z[i] = o.z;
  p.vx[i] = o.vx; p.vy[i] = o.vy; p.vz[i] = o.vz;
  p.life[i] = o.life; p.max[i] = o.life;
  p.size[i] = o.size; p.grow[i] = o.grow ?? 0;
  p.r[i] = o.color.r; p.g[i] = o.color.g; p.b[i] = o.color.b;
  p.cr[i] = o.color.r; p.cg[i] = o.color.g; p.cb[i] = o.color.b;
  p.drag[i] = o.drag ?? 0.985;
  p.grav[i] = o.grav ?? 0;
  p.flick[i] = o.flick ?? 0;
  p.split[i] = o.split ?? 0;
  p.trail[i] = o.trail ?? 0;
  p.soft[i] = o.soft ?? 0;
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
    if ((p.flick[i] ?? 0) > 0) a *= 0.72 + 0.28 * Math.sin(time * 34 + i * 1.7);
    const px = p.x[i] ?? 0;
    const py = p.y[i] ?? 0;
    const pz = p.z[i] ?? 0;
    pos[i * 3] = px;
    pos[i * 3 + 1] = py;
    pos[i * 3 + 2] = pz;
    col[i * 3] = p.r[i] ?? 0;
    col[i * 3 + 1] = p.g[i] ?? 0;
    col[i * 3 + 2] = p.b[i] ?? 0;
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
  from: THREE.Vector3;
  t0: number;
  tFuse: number;
  alt: number;
  done: boolean;
}

interface Shot {
  t0: number;
  t1: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  look: THREE.Vector3;
}

export interface ShowHandle {
  update(dt: number): void;
  camera: THREE.PerspectiveCamera;
  dispose(): void;
  time(): number;
  bursts(): number;
  dbg(): { t: number; shot: number; cut: number; cam: [number, number, number]; fwd: [number, number, number]; burst: [number, number, number] };
  shots(): Array<{ t0: number; t1: number; look: [number, number, number] }>;
  burstTimes(): number[];
  freeze(on: boolean): void;
  alive(): number;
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

  // -- shot list: intro, one window per burst (match cuts on flashes), outro ----------
  const shots: Shot[] = [];
  const center = new THREE.Vector3();
  for (const p of litProps) center.add(new THREE.Vector3(p.x, 1, p.z));
  center.multiplyScalar(1 / Math.max(1, litProps.length));
  const firstT = litProps.length > 0 ? (plan.ignite.get(litProps[0]?.id ?? -1) ?? 0) : 0;
  shots.push({
    t0: 0,
    t1: firstT + 1.2,
    from: new THREE.Vector3(center.x + 16, 7, center.z + 18),
    to: new THREE.Vector3(center.x + 12, 5, center.z + 14),
    look: center.clone(),
  });
  const burstShots: Shot[] = [];
  litProps.forEach((p, i) => {
    const s = shells.find((sh) => sh.id === p.shellIds[0]);
    const alt = s ? showAlt(s) : 14;
    const t0 = (plan.ignite.get(p.id) ?? 0) - 0.4;
    const next = litProps[i + 1];
    const t1 = next ? (plan.ignite.get(next.id) ?? 0) - 0.4 : plan.total + 2;
    const burstPos = new THREE.Vector3(p.x, alt, p.z);
    const shot: Shot =
      i % 2 === 0
        ? {
            t0, t1,
            from: new THREE.Vector3(p.x * 0.25 + 5, 1.7, p.z * 0.25 + 8),
            to: new THREE.Vector3(p.x * 0.25 + 6.5, 2.4, p.z * 0.25 + 9.5),
            look: burstPos,
          }
        : {
            t0, t1,
            from: new THREE.Vector3(p.x + 9, 12, p.z + 11),
            to: new THREE.Vector3(p.x + 11, 15, p.z + 13),
            look: burstPos,
          };
    shots.push(shot);
    burstShots.push(shot);
  });
  shots.push({
    t0: plan.total + 1,
    t1: plan.total + 8,
    from: new THREE.Vector3(0, 7, 18),
    to: new THREE.Vector3(0, 10, 23),
    look: new THREE.Vector3(0, 5, 0),
  });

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
  let t = 0;
  let frozen = false;
  let cutShot = -1;
  let cutEnd = 0;
  let curShot = 0;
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
      spawn(sparks, {
        x, y, z,
        vx: lp[0] * speed, vy: lp[1] * speed, vz: lp[2] * speed,
        life: 1.3 + Math.random() * 0.7,
        size: 0.5 + scale * 0.25,
        color: tmpColor,
        drag: 0.975,
        grav: 3.2,
        flick: 1,
        trail: pat.trails ? 1 : 0,
        split: pat.splits ? 0.55 : 0,
      });
    });
    // smoke ring + flash light (clay-less shells leak more of it)
    const smokePuffs = s.hasClay ? 10 : 18;
    for (let i = 0; i < smokePuffs; i++) {
      const a = (i / smokePuffs) * Math.PI * 2;
      spawn(smoke, {
        x: x + Math.cos(a) * 0.6, y: y + Math.sin(a) * 0.3, z: z + Math.sin(a) * 0.6,
        vx: Math.cos(a) * 0.7, vy: 0.5, vz: Math.sin(a) * 0.7,
        life: 3 + Math.random() * 2, size: 1.3, color: new THREE.Color(0x7d858d),
        grow: 1.0, drag: 0.96, soft: 1,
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
    const s = shells.find((sh) => sh.id === p.shellIds[0]);
    if (!s) return;
    const alt = showAlt(s);
    const tFuse = fuseSeconds(s.fuseColor, s.fuseFt);
    rockets.push({ propId: p.id, from: new THREE.Vector3(p.x, 0.6, p.z), t0: t, tFuse, alt, done: false });
    sfxWhoosh();
    // muzzle flash + smoke
    for (let i = 0; i < 8; i++) {
      spawn(sparks, {
        x: p.x, y: 0.7, z: p.z,
        vx: (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 3, vz: (Math.random() - 0.5) * 3,
        life: 0.35, size: 0.5, color: new THREE.Color(0xffc46a),
      });
    }
    for (let i = 0; i < 4; i++) {
      spawn(smoke, {
        x: p.x, y: 0.5, z: p.z,
        vx: (Math.random() - 0.5) * 0.8, vy: 0.8, vz: (Math.random() - 0.5) * 0.8,
        life: 2.5, size: 1.4, color: new THREE.Color(0x8a8f96), grow: 1.2, soft: 1,
      });
    }
    if (!s.burstCharge) {
      // the foolproof path has consequences: no burst charge -> the shell climbs a
      // little, then thuds down in a grey puff (rocket update handles the rest)
      const r = rockets[rockets.length - 1]!;
      r.alt = 6;
    }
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
        const s = p ? shells.find((sh) => sh.id === p.shellIds[0]) : undefined;
        if (p && s) {
          if (s.burstCharge) {
            burstCount.set(p.id, (burstCount.get(p.id) ?? 0) + 1);
            burstAt(p.x, r.alt, p.z, s, 1);
            // match cut: jump to this burst's shot and hold through the fade
            const idx = litProps.indexOf(p);
            if (idx >= 0 && burstShots[idx]) {
              cutShot = idx + 1;
              cutEnd = t + 2.6;
            }
          } else {
            // dud: thud + grey puff, comic and brief
            sfxThud();
            for (let i = 0; i < 14; i++) {
              spawn(smoke, {
                x: p.x, y: 0.6, z: p.z,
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
      for (let i = 0; i < SPARK_MAX; i += 7) {
        if (sparks.trail[i]! > 0 && sparks.life[i]! > 0.3) {
          spawn(sparks, {
            x: sparks.x[i]!, y: sparks.y[i]!, z: sparks.z[i]!,
            vx: sparks.vx[i]! * 0.12, vy: sparks.vy[i]! * 0.12, vz: sparks.vz[i]! * 0.12,
            life: 0.5, size: sparks.size[i]! * 0.55,
            color: tmpColor.setRGB(sparks.r[i]!, sparks.g[i]!, sparks.b[i]!),
            drag: 0.94, grav: 1.5, flick: 1,
          });
        }
      }
    }
    updatePool(sparks, dt, t);
    updatePool(smoke, dt, t);
    for (const l of lights) l.intensity *= Math.exp(-dt * 3.2);
    // camera: shot windows with match cuts on bursts
    let idx = 0;
    for (let i = 0; i < shots.length; i++) {
      if (t >= shots[i]!.t0) idx = i;
    }
    if (cutShot >= 0 && t < cutEnd) idx = cutShot;
    curShot = idx;
    const shot = shots[idx] ?? shots[shots.length - 1]!;
    const u = clamp01((t - shot.t0) / Math.max(0.1, shot.t1 - shot.t0));
    const e = u * u * (3 - 2 * u);
    camera.position.lerpVectors(shot.from, shot.to, e);
    camera.lookAt(shot.look);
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

  function clamp01(v: number): number {
    return v < 0 ? 0 : v > 1 ? 1 : v;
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
      shot: curShot,
      cut: cutShot,
      cam: camera.position.toArray() as [number, number, number],
      fwd: camera.getWorldDirection(new THREE.Vector3()).toArray() as [number, number, number],
      burst: [lastBurst.x, lastBurst.y, lastBurst.z] as [number, number, number],
    }),
    shots: () => shots.map((s) => ({ t0: +s.t0.toFixed(1), t1: +s.t1.toFixed(1), look: s.look.toArray() as [number, number, number] })),
    burstTimes: () => rockets.map((r) => r.t0 + r.tFuse),
    freeze: (on: boolean) => {
      frozen = on;
    },
    alive: () => {
      let n = 0;
      for (let i = 0; i < SPARK_MAX; i++) if ((sparks.life[i] ?? 0) > 0) n++;
      return n;
    },
  };
}