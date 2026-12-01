// 3D 5" freestyle FPV quad that flies after the cursor.
// Performance: renders into a small canvas that is moved with a CSS transform (compositor only),
// and stops rendering when the tab is hidden.
// Flight model: a damped spring chases a point just behind the cursor; the frame tilts toward its
// acceleration like a real quad, yaws gently into the direction of travel, and reacts to scrolling.
// Click anywhere to make it do a roll.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const canvas = document.getElementById('drone3d');
const ok = canvas
  && !matchMedia('(prefers-reduced-motion: reduce)').matches
  && matchMedia('(pointer: fine)').matches
  && innerWidth >= 900;
if (ok) init(); else if (canvas) canvas.remove();

function init() {
  const SIZE = 360;                                   // CSS px of the drone's canvas
  const DPR = Math.min(devicePixelRatio || 1, 1.75);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(DPR);
  renderer.setSize(SIZE, SIZE, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.02).texture;
  pmrem.dispose();
  scene.environmentIntensity = 0.45;

  const camera = new THREE.PerspectiveCamera(26, 1, 10, 5000);
  camera.position.set(0, 0, 1500);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x101018, 0.6));
  const key = new THREE.DirectionalLight(0xfff4e8, 2.8); key.position.set(-500, 800, 700); scene.add(key);
  const rim = new THREE.DirectionalLight(0x4aa8ff, 1.6); rim.position.set(600, 100, -600); scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffffff, 0.35); fill.position.set(300, -400, 600); scene.add(fill);

  // ───────── Procedural textures ─────────
  const tex = (w, h, draw, repeat) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
    return t;
  };
  // 3K twill carbon weave
  const carbonMap = tex(128, 128, (g, w) => {
    g.fillStyle = '#0c0c0e'; g.fillRect(0, 0, w, w);
    const s = 8;
    for (let y = 0; y < w; y += s) for (let x = 0; x < w; x += s) {
      const k = ((x / s) + (y / s)) % 4 < 2;
      const grd = k ? g.createLinearGradient(x, y, x + s, y) : g.createLinearGradient(x, y, x, y + s);
      grd.addColorStop(0, '#0d0d10'); grd.addColorStop(.5, k ? '#26262c' : '#1b1b20'); grd.addColorStop(1, '#0d0d10');
      g.fillStyle = grd; g.fillRect(x, y, s, s);
    }
  }, 3);
  // shrink-wrapped LiPo label
  const battMap = tex(512, 256, (g, w, h) => {
    g.fillStyle = '#0f0f11'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d9a514'; g.fillRect(0, h * .62, w, h * .1);
    g.fillStyle = '#9a9aa0'; g.font = '700 30px Inter, Arial, sans-serif'; g.fillText('6S 1300', 40, 96);
    g.fillStyle = '#5f5f66'; g.font = '500 18px Inter, Arial, sans-serif'; g.fillText('22.2V · 120C · LiPo', 40, 124);
    g.fillStyle = '#45454b'; g.font = '500 14px monospace'; g.fillText('1300mAh  28.9Wh', 40, 220);
  });
  // motor bell top: machined face with cooling slots
  const bellMap = tex(128, 128, (g, w) => {
    g.fillStyle = '#1a1a1e'; g.fillRect(0, 0, w, w);
    g.translate(w / 2, w / 2);
    for (let i = 0; i < 6; i++) { g.rotate(Math.PI / 3); g.fillStyle = '#050506'; g.beginPath(); g.ellipse(0, 36, 9, 18, 0, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#3a3a40'; g.beginPath(); g.arc(0, 0, 14, 0, Math.PI * 2); g.fill();
  });
  // spinning-prop motion blur (three soft lobes)
  const blurMap = tex(256, 256, (g, w) => {
    g.translate(w / 2, w / 2);
    for (let i = 0; i < 3; i++) {
      g.rotate(Math.PI * 2 / 3);
      const grd = g.createRadialGradient(0, 0, 8, 0, 0, w / 2);
      grd.addColorStop(0, 'rgba(60,64,72,.0)'); grd.addColorStop(.2, 'rgba(60,64,72,.55)'); grd.addColorStop(.9, 'rgba(70,74,84,.35)'); grd.addColorStop(1, 'rgba(70,74,84,0)');
      g.fillStyle = grd; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, w / 2, -0.5, 0.5); g.closePath(); g.fill();
    }
  });

  // ───────── Materials ─────────
  const M = {
    carbon: new THREE.MeshPhysicalMaterial({ map: carbonMap, color: 0xffffff, roughness: 0.42, metalness: 0.15, clearcoat: 0.7, clearcoatRoughness: 0.28 }),
    carbonEdge: new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.7, metalness: 0.1 }),
    tpu: new THREE.MeshStandardMaterial({ color: 0xc99a1e, roughness: 0.85, metalness: 0 }),
    standoff: new THREE.MeshStandardMaterial({ color: 0x3a3a40, roughness: 0.25, metalness: 1 }),
    screw: new THREE.MeshStandardMaterial({ color: 0x8a8a92, roughness: 0.3, metalness: 1 }),
    bell: new THREE.MeshStandardMaterial({ color: 0x1c1c20, roughness: 0.32, metalness: 0.9 }),
    bellTop: new THREE.MeshStandardMaterial({ map: bellMap, roughness: 0.35, metalness: 0.85 }),
    stator: new THREE.MeshStandardMaterial({ color: 0x0e0e10, roughness: 0.6, metalness: 0.5 }),
    copper: new THREE.MeshStandardMaterial({ color: 0xb06a32, roughness: 0.35, metalness: 1 }),
    black: new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.55, metalness: 0.1 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.95 }),
    wire: new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.5 }),
    red: new THREE.MeshStandardMaterial({ color: 0x8e1b1b, roughness: 0.5 }),
    xt60: new THREE.MeshStandardMaterial({ color: 0xd9a514, roughness: 0.6 }),
    batt: new THREE.MeshPhysicalMaterial({ map: battMap, roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.4 }),
    pcb: new THREE.MeshStandardMaterial({ color: 0x0b1a10, roughness: 0.5, metalness: 0.2 }),
    alu: new THREE.MeshStandardMaterial({ color: 0x9a9aa2, roughness: 0.35, metalness: 1 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x050508, roughness: 0.02, metalness: 0.2, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessRange: [200, 600] }),
    prop: new THREE.MeshPhysicalMaterial({ color: 0x2c3038, roughness: 0.2, metalness: 0, transparent: true, opacity: 0.32, side: THREE.DoubleSide }),
    hub: new THREE.MeshStandardMaterial({ color: 0x2c3038, roughness: 0.3 }),
    blur: new THREE.MeshBasicMaterial({ map: blurMap, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }),
    led: new THREE.MeshBasicMaterial({ color: 0x3aa0ff }),
  };

  const rbox = (w, h, d, r, m) => new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), m);
  const cyl = (rt, rb, h, m, seg = 28) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  const plate = (shape, depth) => {
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.35, bevelSize: 0.35, bevelSegments: 1, curveSegments: 16 });
    g.rotateX(Math.PI / 2); g.translate(0, depth / 2, 0);
    return new THREE.Mesh(g, [M.carbon, M.carbonEdge]);
  };
  const roundRect = (w, h, r) => {
    const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
    s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
  };
  const hole = (x, y, r) => { const p = new THREE.Path(); p.absarc(x, y, r, 0, Math.PI * 2, true); return p; };

  // ───────── Model (mm, Y up, nose = -Z) ─────────
  const quad = new THREE.Group();
  const R = 80;
  const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];

  // arms: tapered, with a lightening slot and motor-shaft hole
  const L = R * Math.SQRT2;
  const armShape = new THREE.Shape();
  armShape.moveTo(-6, -10); armShape.lineTo(L - 12, -7); armShape.absarc(L, 0, 15, -Math.PI * .62, Math.PI * .62, false);
  armShape.lineTo(-6, 10); armShape.lineTo(-6, -10);
  const slot = new THREE.Path(); slot.moveTo(24, -2.6); slot.lineTo(L - 34, -2.2); slot.absarc(L - 34, 0, 2.2, -Math.PI / 2, Math.PI / 2, false); slot.lineTo(24, 2.6); slot.absarc(24, 0, 2.6, Math.PI / 2, -Math.PI / 2, false);
  armShape.holes.push(slot, hole(L, 0, 4));
  corners.forEach(([sx, sz]) => {
    const a = plate(armShape, 5); a.rotation.y = -Math.atan2(sz, sx); quad.add(a);
  });

  const bottomShape = roundRect(46, 118, 8); bottomShape.holes.push(hole(0, -20, 6), hole(0, 22, 6));
  const bottom = plate(bottomShape, 2.5); bottom.position.y = -2.6; quad.add(bottom);
  const topShape = roundRect(40, 100, 7); topShape.holes.push(hole(0, -28, 4.5), hole(0, 30, 4.5));
  const top = plate(topShape, 2); top.position.y = 27; quad.add(top);

  [[-17, -44], [17, -44], [-17, 44], [17, 44]].forEach(([x, z]) => {
    const s = cyl(2.6, 2.6, 22, M.standoff, 6); s.position.set(x, 16, z); quad.add(s);
    const sc = cyl(2.6, 2.6, 1.4, M.screw, 12); sc.position.set(x, 29.6, z); quad.add(sc);
  });

  // flight stack with soft mounts
  const esc = rbox(34, 4, 34, 0.8, M.pcb); esc.position.set(0, 5, 6); quad.add(esc);
  const fc = rbox(32, 2.5, 32, 0.8, M.pcb); fc.position.set(0, 11, 6); quad.add(fc);
  [[-12, -6], [12, -6], [-12, 18], [12, 18]].forEach(([x, z]) => { const g = cyl(2.2, 2.2, 6, M.rubber, 10); g.position.set(x, 8, z); quad.add(g); });
  const ledM = rbox(3, 1, 2, .3, M.led); ledM.position.set(13, 12.8, -6); quad.add(ledM);
  const cap = cyl(5, 5, 22, M.black, 16); cap.rotation.z = Math.PI / 2; cap.position.set(0, 4, 46); quad.add(cap);

  // VTX heatsink fins under the top plate
  for (let i = 0; i < 6; i++) { const f = rbox(1, 6, 24, 0.3, M.alu); f.position.set(-10 + i * 4, 22, 26); quad.add(f); }

  // FPV camera, tilted up ~30°, in TPU side plates
  const camRig = new THREE.Group(); camRig.position.set(0, 13, -54); camRig.rotation.x = 0.52;
  camRig.add(rbox(19, 19, 18, 1.5, M.black));
  const barrel = cyl(7.6, 8, 9, M.black, 32); barrel.rotation.x = Math.PI / 2; barrel.position.z = -13; camRig.add(barrel);
  for (let i = 0; i < 3; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(7.8, 0.45, 6, 32), M.black); r.position.z = -10 - i * 2.4; camRig.add(r); }
  const dome = new THREE.Mesh(new THREE.SphereGeometry(6, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2.6), M.glass); dome.rotation.x = -Math.PI / 2; dome.position.z = -17; camRig.add(dome);
  [-12.2, 12.2].forEach(x => { const p = rbox(3.6, 27, 23, 1.2, M.tpu); p.position.set(x, -1, 1); camRig.add(p); });
  quad.add(camRig);

  // battery, straps and XT60 lead
  const batt = rbox(35, 31, 76, 3.5, M.batt); batt.position.set(0, 44.5, 2); quad.add(batt);
  [-18, 22].forEach(z => { const strap = rbox(38, 33.5, 10, 2.5, M.rubber); strap.position.set(0, 44, z); quad.add(strap); });
  const buckle = rbox(14, 2, 12, 0.6, M.alu); buckle.position.set(0, 61.2, 22); quad.add(buckle);
  const xt = rbox(16, 8, 8, 1, M.xt60); xt.position.set(6, 36, 50); xt.rotation.y = 0.3; quad.add(xt);
  [-2, 2].forEach((dx, i) => {
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(dx * 2, 44, 39), new THREE.Vector3(dx * 3, 46, 50), new THREE.Vector3(6 + dx, 38, 54)]);
    quad.add(new THREE.Mesh(new THREE.TubeGeometry(c, 16, 1.8, 8), i ? M.red : M.wire));
  });

  // rear antenna mount + lollipop antenna
  const mount = rbox(24, 10, 12, 2, M.tpu); mount.position.set(0, 31, 52); quad.add(mount);
  const ant = cyl(1, 1, 36, M.black, 8); ant.position.set(0, 44, 64); ant.rotation.x = -0.75; quad.add(ant);
  const antTip = new THREE.Mesh(new THREE.SphereGeometry(5, 20, 14), M.black); antTip.scale.set(1, 1.35, 1); antTip.position.set(0, 57, 77); quad.add(antTip);

  // twisted tri-blade prop
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(4, -4.5); bladeShape.bezierCurveTo(22, -10.5, 46, -9, 62, -3);
  bladeShape.quadraticCurveTo(65, 0, 62, 2.4); bladeShape.bezierCurveTo(46, 4, 22, 5, 4, 4.5); bladeShape.lineTo(4, -4.5);
  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.9, bevelEnabled: false, curveSegments: 12 });
  bladeGeo.translate(0, 0, -0.45); bladeGeo.rotateX(Math.PI / 2);
  { // pitch twist: steeper at the root, flatter at the tip
    const p = bladeGeo.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const a = 0.42 - 0.3 * Math.min(1, v.x / 62);
      p.setXYZ(i, v.x, v.y * Math.cos(a) - v.z * Math.sin(a), v.y * Math.sin(a) + v.z * Math.cos(a));
    }
    bladeGeo.computeVertexNormals();
  }

  const props = [];
  corners.forEach(([sx, sz], i) => {
    const m = new THREE.Group(); m.position.set(sx * R, 0, sz * R);
    const base = cyl(14, 14, 4, M.stator); base.position.y = 7; m.add(base);
    const wind = cyl(13.2, 13.2, 2.2, M.copper); wind.position.y = 10; m.add(wind);
    const bell = cyl(14, 14, 12, M.bell, 40); bell.position.y = 17; m.add(bell);
    const bellTop = new THREE.Mesh(new THREE.CircleGeometry(14, 40), M.bellTop); bellTop.rotation.x = -Math.PI / 2; bellTop.position.y = 23.05; m.add(bellTop);
    const nut = cyl(3.6, 3.6, 4, M.alu, 6); nut.position.y = 31; m.add(nut);
    for (let k = 0; k < 4; k++) { const sc = cyl(1.5, 1.5, 1, M.screw, 10); const a = k * Math.PI / 2 + Math.PI / 4; sc.position.set(Math.cos(a) * 6, -3.2, Math.sin(a) * 6); m.add(sc); }
    // motor wires running along the arm toward the ESC
    const toC = new THREE.Vector3(-sx, 0, -sz).normalize();
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 6, 0), toC.clone().multiplyScalar(18).setY(5.6), toC.clone().multiplyScalar(R * 1.1).setY(5.6)]);
    m.add(new THREE.Mesh(new THREE.TubeGeometry(c, 20, 1.4, 6), M.wire));

    const prop = new THREE.Group(); prop.position.y = 27;
    prop.add(cyl(6.5, 6.5, 6, M.hub, 24));
    const blades = new THREE.Group();
    for (let b = 0; b < 3; b++) { const bl = new THREE.Mesh(bladeGeo, M.prop); bl.rotation.y = b * (Math.PI * 2 / 3); blades.add(bl); }
    if (i === 1 || i === 2) blades.scale.z = -1;                 // mirrored props on the reverse-spinning pair
    prop.add(blades);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(64, 48), M.blur); disc.rotation.x = -Math.PI / 2; disc.position.y = 0.5; prop.add(disc);
    prop.userData = { dir: (i === 0 || i === 3) ? 1 : -1, disc };
    m.add(prop); props.push(prop);
    quad.add(m);
  });
  quad.position.y = -24;

  // pose: root → view (show the top) → yaw → pitch → roll → quad
  const root = new THREE.Group(), view = new THREE.Group(), yaw = new THREE.Group(), pitch = new THREE.Group(), roll = new THREE.Group();
  root.add(view); view.add(yaw); yaw.add(pitch); pitch.add(roll); roll.add(quad);
  view.rotation.x = 0.5;
  root.scale.setScalar(0.88);
  scene.add(root);

  // ───────── Flight model ─────────
  let W = innerWidth, H = innerHeight;
  addEventListener('resize', () => { W = innerWidth; H = innerHeight; });
  const home = () => ({ x: W - Math.max(90, (W - Math.min(1200, W - 48)) / 2), y: H * 0.62 });
  const pos = { x: W + 200, y: -160 };       // flies in from the top-right corner
  const vel = { x: 0, y: 0 };
  let target = home();
  let yawA = 0, rollA = 0, pitchA = 0, flip = -1, flipDir = 1;

  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    // trail just below-right of the cursor so it never covers what you're pointing at
    target = { x: e.clientX + 96, y: e.clientY + 78 };
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { target = home(); });
  addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && flip < 0) { flip = 0; flipDir = vel.x >= 0 ? 1 : -1; }
  }, { passive: true });

  let lastScroll = scrollY, scrollV = 0;
  addEventListener('scroll', () => { const d = scrollY - lastScroll; lastScroll = scrollY; vel.y -= d * 1.6; scrollV += d; }, { passive: true });

  canvas.style.opacity = 1;
  let prev = performance.now(), t = 0, running = true;
  document.addEventListener('visibilitychange', () => {
    running = !document.hidden;
    if (running) { prev = performance.now(); requestAnimationFrame(frame); }
  });

  const K = 38, C = 9.5;                    // spring stiffness / damping (slightly under-damped → natural overshoot)
  const clamp = (v, a) => Math.max(-a, Math.min(a, v));
  const ease = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.033, (now - prev) / 1000); prev = now; t += dt;

    const ax = K * (target.x - pos.x) - C * vel.x;
    const ay = K * (target.y - pos.y) - C * vel.y;
    vel.x += ax * dt; vel.y += ay * dt;
    pos.x += vel.x * dt; pos.y += vel.y * dt;
    scrollV *= 0.9;

    // attitude follows acceleration (a quad tilts in order to accelerate), all smoothed
    const k = Math.min(1, dt * 10);
    rollA += (clamp(-ax * 0.00022, 0.75) - rollA) * k;
    pitchA += (clamp(ay * 0.00016 + scrollV * 0.002, 0.55) - pitchA) * k;
    yawA += (clamp(-vel.x * 0.0009, 0.6) - yawA) * Math.min(1, dt * 2.2);

    let flipAngle = 0;
    if (flip >= 0) { flip += dt / 0.75; flipAngle = -flipDir * ease(Math.min(1, flip)) * Math.PI * 2; if (flip >= 1) flip = -1; }

    const hover = Math.sin(t * 2.1) * 3 + Math.sin(t * 3.7) * 1.2;
    yaw.rotation.y = yawA + Math.sin(t * 0.5) * 0.06;
    pitch.rotation.x = pitchA + Math.sin(t * 1.3) * 0.025;
    roll.rotation.z = rollA + flipAngle + Math.sin(t * 1.7) * 0.025;

    const throttle = 1 + Math.min(1, Math.hypot(ax, ay) / 9000) + (flip >= 0 ? 0.6 : 0);
    props.forEach(p => {
      p.rotation.y += p.userData.dir * 0.9 * throttle;
      p.userData.disc.rotation.z -= p.userData.dir * 0.21;
    });

    canvas.style.transform = `translate3d(${(pos.x - SIZE / 2).toFixed(1)}px, ${(pos.y + hover - SIZE / 2).toFixed(1)}px, 0)`;
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
