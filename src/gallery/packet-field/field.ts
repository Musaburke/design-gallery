// Nodes drift a few pixels, each linked to its nearest neighbours. Packets pick a short route of linked
// nodes and hop along it. Draws at about 30 frames a second, only while on screen.
// Reduced motion: one still frame of the network.

interface Node { x: number; y: number; ax: number; ay: number; px: number; py: number; sp: number }
interface Trip { path: number[]; t0: number; tone: string }

const TONES = ['#8a7430', '#46714f', '#44608a', '#8b5034'];
const HOP = 2200;
const MAX = 9;

export function mountField(canvas: HTMLCanvasElement) {
  const g = canvas.getContext('2d')!;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w = 0, h = 0, nodes: Node[] = [], links: [number, number][] = [], trips: Trip[] = [];
  let raf = 0, last = 0, next = 0, seen = false;

  function layout() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Seeded, so the layout is the same on every visit.
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const count = Math.round(Math.min(46, Math.max(18, (w * h) / 14000)));
    nodes = Array.from({ length: count }, () => ({
      x: rnd() * w, y: rnd() * h,
      ax: 4 + rnd() * 8, ay: 4 + rnd() * 8, px: rnd() * 6.28, py: rnd() * 6.28, sp: 0.00012 + rnd() * 0.00016,
    }));
    links = []; trips = [];
    nodes.forEach((n, i) => {
      const near = nodes
        .map((m, j) => [j, Math.hypot(m.x - n.x, m.y - n.y)] as const)
        .filter(([j]) => j !== i)
        .sort((a, b) => a[1] - b[1]);
      for (const [j, d] of near.slice(0, rnd() < 0.5 ? 1 : 2)) {
        if (d < Math.max(160, w * 0.22) && !links.some(([a, b]) => a === j && b === i)) links.push([i, j]);
      }
    });
  }

  function draw(t: number) {
    g.clearRect(0, 0, w, h);
    const p = nodes.map((n) => [n.x + Math.sin(t * n.sp + n.px) * n.ax, n.y + Math.cos(t * n.sp * 0.8 + n.py) * n.ay]);
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(43, 38, 34, 0.16)';
    g.beginPath();
    for (const [a, b] of links) { g.moveTo(p[a][0], p[a][1]); g.lineTo(p[b][0], p[b][1]); }
    g.stroke();
    g.fillStyle = 'rgba(43, 38, 34, 0.32)';
    for (const [x, y] of p) { g.beginPath(); g.arc(x, y, 1.8, 0, Math.PI * 2); g.fill(); }
    trips = trips.filter((tr) => t - tr.t0 < HOP * (tr.path.length - 1));
    for (const tr of trips) {
      const hops = tr.path.length - 1;
      const k = (t - tr.t0) / (HOP * hops);
      const seg = Math.min(hops - 1, Math.floor(k * hops));
      const f = k * hops - seg;
      const e = f < 0.5 ? 2 * f * f : 1 - (-2 * f + 2) ** 2 / 2;
      const [x1, y1] = p[tr.path[seg]], [x2, y2] = p[tr.path[seg + 1]];
      const x = x1 + (x2 - x1) * e - 9, y = y1 + (y2 - y1) * e - 6;
      g.globalAlpha = Math.max(0, Math.min(1, k * hops * 5, (1 - k) * hops * 5));
      g.fillStyle = tr.tone;
      // A small folder tab for a packet.
      g.beginPath();
      g.moveTo(x, y); g.lineTo(x + 7, y); g.lineTo(x + 9.5, y + 2.5); g.lineTo(x + 18, y + 2.5);
      g.lineTo(x + 18, y + 12); g.lineTo(x, y + 12);
      g.closePath(); g.fill();
      g.globalAlpha = 1;
    }
  }

  // Start on a random link, then keep walking to linked nodes, never straight back.
  function send(t: number) {
    const [a, b] = links[Math.floor(Math.random() * links.length)];
    const path = Math.random() < 0.5 ? [a, b] : [b, a];
    const hops = 2 + Math.floor(Math.random() * 2);
    while (path.length <= hops) {
      const here = path[path.length - 1], back = path[path.length - 2];
      const on = links.filter((l) => l.includes(here) && !l.includes(back)).map(([x, y]) => (x === here ? y : x));
      if (!on.length) break;
      path.push(on[Math.floor(Math.random() * on.length)]);
    }
    trips.push({ path, t0: t, tone: TONES[Math.floor(Math.random() * TONES.length)] });
  }

  function frame(t: number) {
    raf = requestAnimationFrame(frame);
    if (t - last < 32) return;
    last = t;
    if (trips.length < MAX && t > next && links.length) { send(t); next = t + 450 + Math.random() * 650; }
    draw(t);
  }

  const run = () => {
    cancelAnimationFrame(raf);
    if (seen && !document.hidden && !reduce) raf = requestAnimationFrame(frame);
  };
  new ResizeObserver(() => { layout(); draw(performance.now()); }).observe(canvas);
  new IntersectionObserver(([e]) => { seen = !!e?.isIntersecting; run(); }).observe(canvas);
  document.addEventListener('visibilitychange', run);
}
