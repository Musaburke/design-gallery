// Real 3D glass, close up and out of focus: a macro shot rather than an object floating in space.
// A flattened glass ring with a bronze rim holds still while a small glass pebble drifts below it, both refracting
// a soft lit backdrop, with a depth-of-field pass so most of it melts into bokeh. Click to drop a cloud of ink
// behind the glass: it billows in curling tendrils, bends through the ring and thins away, and each drop
// briefly speeds the scene up. Runs only while on screen; reduced motion draws one still frame.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Color, Group, Mesh, TorusGeometry, PlaneGeometry, SphereGeometry, WebGLRenderTarget, HalfFloatType,
  MeshPhysicalMaterial, MeshBasicMaterial, CanvasTexture, PMREMGenerator, ACESFilmicToneMapping, SRGBColorSpace, Vector2, type Material,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const INK = '#1f2a2a';
const ctx = (c: HTMLCanvasElement) => c.getContext('2d')!;

// A soft lit backdrop the glass refracts: this is what makes it glow instead of looking grey.
// Drawn once into `base`; the live texture is base plus any ink that is still spreading.
function backdrop() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 640;
  const g = ctx(c);
  g.fillStyle = INK; g.fillRect(0, 0, c.width, c.height);
  const blob = (x: number, y: number, r: number, col: string) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height);
  };
  blob(760, 260, 460, 'rgba(176, 222, 184, 1)');
  blob(560, 470, 340, 'rgba(120, 186, 138, .95)');
  blob(900, 520, 260, 'rgba(214, 222, 200, .8)');
  blob(260, 560, 300, 'rgba(150, 104, 62, .55)');
  const live = document.createElement('canvas'); live.width = c.width; live.height = c.height;
  ctx(live).drawImage(c, 0, 0);
  const tex = new CanvasTexture(live); tex.colorSpace = SRGBColorSpace;
  return { tex, base: c, live };
}

interface Drop { x: number; y: number; vx: number; vy: number; r: number; life: number; seed: number; grow: number }

// Ink in water: a cloud of colour behind the big ring that billows out, then thins away (about 3 s).
function inkCloud() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 320;
  const g = ctx(c);
  let drops: Drop[] = [], left = 0, rgb = '0,0,0', clock = 0;
  return {
    canvas: c,
    get active() { return left > 0; },
    spill(colour: string) {
      rgb = colour; left = 3.6;
      for (let i = 0; i < 40; i++) {
        const a = Math.random() * Math.PI * 2, sp = 18 + Math.random() * 46;
        drops.push({ x: 300 + (Math.random() - .5) * 30, y: 150 + (Math.random() - .5) * 24, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * .7 - 8,
          r: 3 + Math.random() * 6, life: .5 + Math.random() * .5, seed: Math.random() * 50, grow: 8 + Math.random() * 12 });
      }
    },
    step(dt: number) {
      if (left <= 0) return;
      left -= dt; clock += dt;
      // the whole cloud thins steadily...
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = `rgba(0,0,0,${1 - Math.exp(-dt / 1.0)})`; g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = 'source-over';
      // ...while each drop drifts on a slow swirl, slows down, and swells as it spreads
      for (const d of drops) {
        d.vx += Math.sin(d.y * .035 + d.seed + clock * .9) * 34 * dt;
        d.vy += Math.cos(d.x * .03 + d.seed * 1.3 + clock * .7) * 34 * dt - 4 * dt;
        const drag = Math.exp(-dt * .9); d.vx *= drag; d.vy *= drag;
        d.x += d.vx * dt; d.y += d.vy * dt; d.r += d.grow * dt; d.life -= dt / 2.4;
        if (d.life <= 0) continue;
        const gr = g.createRadialGradient(d.x, d.y, 0, d.x, d.y, d.r);
        gr.addColorStop(0, `rgba(${rgb},${.035 * d.life})`); // faint per frame: it builds up as it trails
        gr.addColorStop(1, `rgba(${rgb},0)`);
        g.fillStyle = gr; g.beginPath(); g.arc(d.x, d.y, d.r, 0, Math.PI * 2); g.fill();
      }
      drops = drops.filter((d) => d.life > 0);
      if (left <= 0) { drops = []; g.clearRect(0, 0, c.width, c.height); }
    },
  };
}

export function mountGlass(canvas: HTMLCanvasElement) {
  let renderer: WebGLRenderer;
  try { renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
  catch { canvas.remove(); return null; }
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.3;
  renderer.outputColorSpace = SRGBColorSpace;

  const scene = new Scene();
  scene.background = new Color(INK);
  const pmrem = new PMREMGenerator(renderer);
  // The studio the glass reflects, tinted mint (lights) and deep green (walls), so reflections read green, not chrome.
  const room = new RoomEnvironment();
  room.traverse((o) => {
    const m = (o as Mesh).material as (Material & { color?: Color; isMeshBasicMaterial?: boolean }) | undefined;
    if (!m) return;
    if (m.isMeshBasicMaterial) m.color?.multiply(new Color(.78, 1, .84));
    else m.color?.multiply(new Color(.42, .62, .5));
  });
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  scene.environmentIntensity = 1.05;

  const camera = new PerspectiveCamera(32, 1, .1, 100);
  camera.position.set(0, 0, 8);

  const bd = backdrop(), ink = inkCloud(), liveCtx = ctx(bd.live);
  // a faint fixed noise layer: dithers what's left of any banding
  const noise = document.createElement('canvas'); noise.width = 256; noise.height = 160;
  { const nx = ctx(noise), im = nx.createImageData(256, 160);
    for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 6; }
    nx.putImageData(im, 0, 0); }
  const back = new Mesh(new PlaneGeometry(26, 16), new MeshBasicMaterial({ map: bd.tex, toneMapped: false }));
  const inkFrame = (dt: number) => {
    if (!ink.active) return;
    ink.step(dt);
    liveCtx.drawImage(bd.base, 0, 0);
    // softened so faint ink has no colour steps (the depth blur would magnify them into a grid)
    liveCtx.filter = 'blur(10px)';
    liveCtx.drawImage(ink.canvas, 0, 0, bd.live.width, bd.live.height);
    liveCtx.filter = 'none';
    liveCtx.drawImage(noise, 0, 0, bd.live.width, bd.live.height);
    bd.tex.needsUpdate = true;
  };
  back.position.set(1.5, 0, -6);
  scene.add(back);

  const glass = (tint: string, dist: number) => new MeshPhysicalMaterial({
    color: tint, transmission: 1, thickness: 2.2, roughness: .1, ior: 1.45,
    attenuationColor: '#3f9a6c', attenuationDistance: dist * 1.6, clearcoat: 1, clearcoatRoughness: .06,
    specularIntensity: 1, envMapIntensity: 1.1, dispersion: .2,
  });
  const bronze = new MeshPhysicalMaterial({ color: '#b98a5a', metalness: 1, roughness: .22, clearcoat: .6, envMapIntensity: 1.4 });

  // One shell = a flattened glass ring with a thin bronze rim along its outer edge.
  const shell = (R: number, tube: number, flat: number, mat: Material) => {
    const g = new Group();
    const body = new Mesh(new TorusGeometry(R, tube, 96, 360), mat); body.scale.set(1, 1, flat);
    const rim = new Mesh(new TorusGeometry(R + tube * .96, tube * .045, 24, 360), bronze); rim.scale.set(1, 1, flat);
    g.add(body, rim);
    return g;
  };
  const world = new Group(); scene.add(world);
  // One big ring that holds still on the right, and a small glass pebble drifting low, mostly clear of the ring.
  const a = shell(3.7, 1.15, .4, glass('#bfe3c6', .9)); a.position.set(3.3, .2, -1.6); a.rotation.set(1.0, .38, .2);
  const pebbleMat = glass('#e2f2e2', 1.4); pebbleMat.roughness = .22; pebbleMat.clearcoatRoughness = .2; // soft highlights on a small shape
  const b = new Mesh(new SphereGeometry(.47, 128, 96), pebbleMat); b.scale.set(1, .62, .8);
  b.position.set(1.7, -2.1, -.3);
  world.add(a, b);

  // 4x multisampled, half-float buffers: clean edges and smooth highlights through the post passes.
  const composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { samples: 4, type: HalfFloatType }));
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new BokehPass(scene, camera, { focus: 9.4, aperture: .0045, maxblur: .011 }));
  composer.addPass(new OutputPass());

  // Sharp (device pixels, capped at 1.5x since a page may hold several); steps down on its own if frames run slow.
  let ratio = Math.min(devicePixelRatio || 1, 1.5), slow = 0, frames = 0;
  const size = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
    composer.setPixelRatio(ratio); composer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  size();

  let t = 6, surge = 0, raf = 0, last = 0, visible = true;
  const mouse = new Vector2(), look = new Vector2();
  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.set((e.clientX - r.left) / r.width - .5, (e.clientY - r.top) / r.height - .5);
  }, { passive: true });
  canvas.addEventListener('pointerleave', () => mouse.set(0, 0));
  const SPEED = .3;
  const pose = () => {
    // the big ring only follows the pointer a touch; the pebble does the moving
    world.rotation.set(look.y * .06, look.x * .09, 0);
    b.rotation.set(Math.sin(t * .5) * .7, t * .4, .4 + Math.sin(t * .31) * .5);
    b.position.set(1.7 + Math.cos(t * .27) * .5, -2.1 + Math.sin(t * .33) * .18, -.3 + Math.sin(t * .21) * .25);
  };
  const draw = () => { pose(); composer.render(); };
  const frame = (now: number) => {
    const raw = (now - (last || now)) / 1000, dt = Math.min(.05, raw); last = now;
    if (raw > 0 && ++frames > 30) { slow = raw > .036 ? slow + 1 : Math.max(0, slow - 1); if (slow > 40 && ratio > .75) { ratio *= .8; slow = 0; size(); } }
    t += dt * SPEED * (1 + surge * 4);
    surge *= Math.exp(-dt / .8); inkFrame(dt);
    look.lerp(mouse, Math.min(1, dt * 2));
    draw();
    raf = requestAnimationFrame(frame);
  };
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const run = () => {
    cancelAnimationFrame(raf); last = 0;
    if (!visible || document.hidden) return;
    if (reduce()) { draw(); return; }
    raf = requestAnimationFrame(frame);
  };
  new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; run(); }).observe(canvas);
  document.addEventListener('visibilitychange', run);
  new ResizeObserver(() => { size(); if (reduce()) draw(); }).observe(canvas);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(raf); });
  canvas.addEventListener('webglcontextrestored', run);
  run();

  let green = true;
  return {
    /** Drop a cloud of ink behind the glass; alternates green and red. Skipped with reduced motion. */
    spill() {
      if (reduce()) return;
      surge = 1; ink.spill(green ? '92,178,112' : '196,86,64'); green = !green;
    },
  };
}
