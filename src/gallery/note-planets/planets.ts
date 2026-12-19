// The solar system: banded planets painted on a canvas, each with a bright rim, a faint orbit
// and its own moons. Seeded, so it looks the same on every load. The cursor tilts the view.
import * as THREE from 'three';
import { createStage } from '../../lib/stage';

// One entry per folder: colour and how many notes it holds.
const FOLDERS: [number, number][] = [[0xf38ba8, 3], [0xfab387, 5], [0xa6e3a1, 2], [0x89b4fa, 7], [0xcba6f7, 4], [0x94e2d5, 3]];

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// Value noise that wraps sideways, so a planet has no seam.
function noise(gw: number, gh: number) {
  const grid = Array.from({ length: gw * (gh + 1) }, rnd);
  const at = (x: number, y: number) => grid[(x % gw) + Math.min(y, gh) * gw];
  const ease = (t: number) => t * t * (3 - 2 * t);
  return (u: number, v: number) => {
    const x = u * gw, y = v * gh, x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = ease(x - x0), fy = ease(y - y0);
    const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
    const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
    return top * (1 - fy) + bottom * fy;
  };
}

function paint(w: number, h: number, pixel: (u: number, v: number) => number[]) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) img.data.set(pixel(x / w, y / h), (y * w + x) * 4);
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Gas-giant bands between a dark and a light shade of one colour.
function surface(hex: number, bands: number) {
  const big = noise(8, 4), fine = noise(24, 12);
  const base = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
  return paint(256, 128, (u, v) => {
    const band = Math.sin((v * bands + big(u, v) * 1.1 + fine(u, v) * 0.4) * Math.PI * 2) * 0.5 + 0.5;
    const shade = 0.45 + 0.6 * band + (fine(u, v) - 0.5) * 0.35;
    return [...base.map((c) => Math.min(255, c * shade)), 255];
  });
}

const glow = () => paint(128, 128, (u, v) => {
  const r = Math.min(1, Math.hypot(u - 0.5, v - 0.5) * 2);
  return [255, 255, 255, 255 * (1 - r) ** 2.2];
});

// A bright rim where the planet meets space.
const rim = (hex: number) => new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color(hex) } },
  vertexShader: `varying vec3 n; varying vec3 v;
    void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); n = normalize(normalMatrix * normal); v = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform vec3 color; varying vec3 n; varying vec3 v;
    void main() { float f = pow(1.0 - max(dot(n, v), 0.0), 2.6) * 1.4; gl_FragColor = vec4(color * f, f);
    #include <colorspace_fragment>
    }`,
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});

export function mountPlanets(canvas: HTMLCanvasElement) {
  const stage = createStage(canvas, 40);
  if (!stage) return;
  const { scene, camera, run } = stage;
  const sphere = new THREE.SphereGeometry(1, 40, 24);
  const soft = glow();

  const system = new THREE.Group();
  scene.add(system);
  scene.add(new THREE.AmbientLight(0x8890c0, 0.9));
  scene.add(new THREE.PointLight(0xfff0d0, 3.2, 0, 0));

  const sun = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ map: surface(0xffc978, 5) }));
  sun.scale.setScalar(1.1);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: 0xffb056, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.scale.setScalar(5.6);
  system.add(sun, halo);

  const orbitLine = (radius: number, opacity: number) => new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(Array.from({ length: 96 }, (_, i) => {
      const a = (i / 96) * Math.PI * 2;
      return new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius);
    })),
    new THREE.LineBasicMaterial({ color: 0x9aa4ff, transparent: true, opacity, depthWrite: false }),
  );

  const planets = FOLDERS.map(([hex, notes], i) => {
    const radius = 2.4 + i * 1.05;
    const orbit = new THREE.Group();
    orbit.rotation.set((rnd() - 0.5) * 0.28, 0, (rnd() - 0.5) * 0.28);
    orbit.add(orbitLine(radius, 0.14));
    system.add(orbit);

    const at = new THREE.Group();
    orbit.add(at);
    const size = 0.26 + notes * 0.04;
    const body = new THREE.Mesh(sphere, new THREE.MeshLambertMaterial({ map: surface(hex, 3 + Math.floor(rnd() * 5)) }));
    body.scale.setScalar(size);
    const air = new THREE.Mesh(sphere, rim(hex));
    air.scale.setScalar(size * 1.14);
    at.add(body, air);

    const moons = Array.from({ length: notes }, (_, k) => {
      const moon = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).lerp(new THREE.Color(0xffffff), 0.45) }));
      moon.scale.setScalar(0.035 + rnd() * 0.025);
      at.add(moon);
      return { moon, r: size * 1.6 + k * 0.07, a: rnd() * 6.28, speed: 0.0006 + rnd() * 0.0008 };
    });
    return { at, body, moons, radius, a: rnd() * 6.28, speed: 0.00022 / Math.sqrt(1 + i) };
  });

  const stars = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 500 }, () =>
    new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(40 + rnd() * 20)));
  scene.add(new THREE.Points(stars, new THREE.PointsMaterial({ color: 0xcdd3ff, size: 1.3, sizeAttenuation: false, transparent: true, opacity: 0.6 })));

  // The canvas takes its own pointer, so several copies on a page tilt on their own.
  const pointer = { x: 0, y: 0 };
  canvas.addEventListener('pointermove', (e) => {
    const box = canvas.getBoundingClientRect();
    pointer.x = ((e.clientX - box.left) / box.width) * 2 - 1;
    pointer.y = ((e.clientY - box.top) / box.height) * 2 - 1;
  });
  canvas.addEventListener('pointerleave', () => { pointer.x = pointer.y = 0; });

  let tx = 0, ty = 0;
  run((t) => {
    tx += (pointer.x - tx) * 0.04;
    ty += (pointer.y - ty) * 0.04;
    // Back off far enough for the widest orbit to fit, whatever the frame's shape.
    const distance = 17 / Math.min(1, camera.aspect * 0.72);
    const height = 0.46 + ty * 0.25;
    camera.position.set(Math.sin(tx * 0.5) * Math.cos(height) * distance, Math.sin(height) * distance, Math.cos(tx * 0.5) * Math.cos(height) * distance);
    camera.lookAt(0, -0.4, 0);
    sun.rotation.y = t * 0.00012;
    for (const p of planets) {
      const a = p.a + t * p.speed;
      p.at.position.set(Math.cos(a) * p.radius, 0, Math.sin(a) * p.radius);
      p.body.rotation.y = t * 0.0005;
      for (const m of p.moons) {
        const b = m.a + t * m.speed;
        m.moon.position.set(Math.cos(b) * m.r, Math.sin(b) * m.r * 0.22, Math.sin(b) * m.r);
      }
    }
  });
}
