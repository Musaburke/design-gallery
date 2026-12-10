// A stepped fence of black glass columns forming a valley. The columns breathe on a slow wave and rise near the
// pointer, and one streak of prism light trickles along the outline: across each top, round the turn, down or up
// the step. Transform-only motion; holds still on reduced motion; pauses off screen and when the tab is hidden.
const P = { high: 0.86, low: 0.32, amp: 9, lift: 26 };

// Small fixed irregularities so the fence feels made, not generated. Same every load.
const JITTER = [0.02, -0.025, 0.015, -0.01, 0.03, -0.02, 0.01, -0.03, 0.02, -0.015, 0.025];
export const WIDTHS = [1.04, 0.96, 1.02, 1, 0.95, 1.05, 0.98, 1.03, 0.97, 1.01, 1];
export const SHADES = [0, 0.012, -0.006, 0.008, -0.01, 0.014, 0.004, -0.008, 0.01, -0.004, 0.006];

export function heights(n: number) {
  const p = P;
  const c = (n - 1) / 2 + 0.6; // lowest point a little off-centre
  return Array.from({ length: n }, (_, i) => {
    const d = Math.min(1, Math.abs(i - c) / c); // 0 low point .. 1 edges
    return p.low + (p.high - p.low) * Math.pow(d, 1.15) + JITTER[i % JITTER.length];
  });
}

// The glint: a soft streak of prism light trickling along the fence outline, across each top,
// round a small turn, down or up the step and on, at one slow pace; it rests 1.5 s off screen.
// Colour stops across the streak (0 = tail, 1 = head): [position, r, g, b, alpha].
const STOPS: [number, number, number, number, number][] = [
  [0, 232, 85, 63, 0],
  [0.19, 232, 85, 63, 0.7],
  [0.31, 241, 178, 60, 0.8],
  [0.47, 255, 255, 255, 0.95],
  [0.62, 127, 211, 240, 0.85],
  [0.78, 75, 111, 224, 0.7],
  [1, 75, 111, 224, 0],
];
const STREAK = 150; // px of light along the outline
const SPEED = 42; // px per second along the outline: a slow trickle, the same pace up, down and across
const REST = 1500; // ms off screen before the next pass
const CORNER = 5; // px radius where the light turns
const BASE = [0, 0, 0]; // the glint fades to black, which the screen blend (.gf-glint in GlassFence.astro) turns invisible, so colours stay pure
function stopAt(f: number) {
  let i = 0;
  while (i < STOPS.length - 2 && f > STOPS[i + 1][0]) i++;
  const [p0, ...a] = STOPS[i];
  const [p1, ...b] = STOPS[i + 1];
  const m = Math.min(1, Math.max(0, (f - p0) / (p1 - p0)));
  return a.map((v, j) => v + (b[j] - v) * m);
}
// Mostly steady with a soft start and finish, so it trickles rather than surges.
const ease = (u: number) => 0.7 * u + 0.3 * ((1 - Math.cos(Math.PI * u)) / 2);


export function mountFence(el: HTMLElement) {
  const cols = Array.from(el.querySelectorAll<HTMLElement>('[data-col]'));
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const p = P;
  let raf = 0;
  let visible = true;
  let pointerX = -1; // 0..1 across the fence, -1 = away
  const lift = cols.map(() => 0);
  const offset = cols.map(() => 0);
  const canvas = el.querySelector<HTMLCanvasElement>('canvas');
  const ctx = canvas?.getContext('2d') || null;
  let box = { lefts: [] as number[], widths: [] as number[], h: 0, w: 0 };
  let last = 0;

  type Seg = { x0: number; y0: number; x1: number; y1: number; len: number };
  /** The fence outline as straight pieces: along each top, a small rounded turn, up or down the step, turn again. */
  const outline = () => {
    const pts: [number, number][] = [];
    cols.forEach((c, i) => {
      const w = box.widths[i];
      if (!w) return; // hidden on small screens
      const y = (Number(c.dataset.top) / 100) * box.h + offset[i] + 1.5;
      pts.push([box.lefts[i], y], [box.lefts[i] + w, y]);
    });
    const segs: Seg[] = [];
    const line = (x0: number, y0: number, x1: number, y1: number) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      if (len > 0.01) segs.push({ x0, y0, x1, y1, len });
    };
    // A rounded turn, as 4 short straight pieces (a quarter circle around (cx, cy)).
    const turn = (cx: number, cy: number, r: number, a0: number, a1: number) => {
      for (let k = 0; k < 4; k++) {
        const p = a0 + ((a1 - a0) * k) / 4;
        const q = a0 + ((a1 - a0) * (k + 1)) / 4;
        line(cx + r * Math.cos(p), cy + r * Math.sin(p), cx + r * Math.cos(q), cy + r * Math.sin(q));
      }
    };
    if (!pts.length) return { segs, len: 0 };
    let [x, y] = pts[0];
    for (let k = 1; k < pts.length - 1; k += 2) {
      const [xe, ya] = pts[k];
      const yb = pts[k + 1][1];
      const r = Math.min(CORNER, Math.abs(yb - ya) / 2);
      if (r < 0.5) { line(x, y, xe, ya); [x, y] = [xe, yb]; continue; }
      line(x, y, xe - r, ya);
      if (yb > ya) {
        // Down: turn from heading right to heading down, then down to right.
        turn(xe - r, ya + r, r, -Math.PI / 2, 0);
        line(xe, ya + r, xe, yb - r);
        turn(xe + r, yb - r, r, Math.PI, Math.PI / 2);
      } else {
        // Up: turn from heading right to heading up, then up to right.
        turn(xe - r, ya - r, r, Math.PI / 2, 0);
        line(xe, ya - r, xe, yb + r);
        turn(xe + r, yb + r, r, Math.PI, (3 * Math.PI) / 2);
      }
      [x, y] = [xe + r, yb];
    }
    const last = pts[pts.length - 1];
    line(x, y, last[0], last[1]);
    return { segs, len: segs.reduce((n, sg) => n + sg.len, 0) };
  };

  let cycleStart = 0;
  const drawGlint = (t: number) => {
    if (!ctx || !canvas) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const { segs, len } = outline();
    if (!len) return;
    const travel = ((len + 2 * STREAK) / SPEED) * 1000;
    if (!cycleStart || t - cycleStart > travel + REST) cycleStart = t;
    const u = (t - cycleStart) / travel;
    if (u >= 1) return; // resting off screen
    const head = -STREAK + (len + 2 * STREAK) * ease(u);
    const tail = head - STREAK;
    // Light each piece the streak covers with a native gradient, colours set by distance along the streak.
    let start = 0;
    for (const sg of segs) {
      const a = Math.max(tail, start);
      const b = Math.min(head, start + sg.len);
      if (b > a) {
        const pa = (a - start) / sg.len;
        const pb = (b - start) / sg.len;
        const xa = sg.x0 + (sg.x1 - sg.x0) * pa, ya = sg.y0 + (sg.y1 - sg.y0) * pa;
        const xb = sg.x0 + (sg.x1 - sg.x0) * pb, yb = sg.y0 + (sg.y1 - sg.y0) * pb;
        const g = ctx.createLinearGradient(xa, ya, xb, yb);
        for (let j = 0; j <= 4; j++) {
          const [cr, cg, cb, al] = stopAt((a + ((b - a) * j) / 4 - tail) / STREAK);
          // Solid colours faded toward black: drawn with a screen blend, black adds no light, so the ends
          // fade cleanly while pieces still overlap at every join with no gaps and no brighter spots.
          const mix = (c: number, k: number) => Math.round(BASE[k] + (c - BASE[k]) * al);
          g.addColorStop(j / 4, `rgb(${mix(cr, 0)},${mix(cg, 1)},${mix(cb, 2)})`);
        }
        ctx.strokeStyle = g;
        ctx.beginPath();
        ctx.moveTo(xa, ya);
        ctx.lineTo(xb, yb);
        ctx.stroke();
      }
      start += sg.len;
      if (start > head) break;
    }
  };

  const frame = (t: number) => {
    const w = box.w;
    const dt = last ? Math.min(64, t - last) : 16.7;
    last = t;
    const k = 1 - Math.pow(0.92, dt / 16.7); // same speed at any refresh rate
    cols.forEach((c, i) => {
      const centre = box.widths[i] && w ? (box.lefts[i] + box.widths[i] / 2) / w : -9; // measured, so hidden columns are skipped
      const near = pointerX < 0 ? 0 : Math.exp(-Math.pow((centre - pointerX) * w / 220, 2));
      lift[i] += (near * p.lift - lift[i]) * k; // eased, never snaps
      const wave = Math.sin(t / 2400 + i * 0.7) * p.amp;
      offset[i] = wave - lift[i];
      c.style.transform = `translate3d(0, calc(${c.dataset.top}% + ${offset[i].toFixed(2)}px), 0)`;
    });
    drawGlint(t);
    raf = requestAnimationFrame(frame);
  };
  const start = () => {
    cancelAnimationFrame(raf);
    last = 0;
    el.classList.toggle('gf-paused', !(visible && !document.hidden));
    if (visible && !document.hidden && !still.matches) raf = requestAnimationFrame(frame);
  };
  const onMove = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    pointerX = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom ? (e.clientX - r.left) / r.width : -1;
  };
  const onLeave = () => (pointerX = -1);
  const measure = () => {
    const left = el.getBoundingClientRect().left;
    if (canvas && ctx) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(el.clientWidth * dpr);
      canvas.height = Math.round(el.clientHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3;
    }
    box = {
      lefts: cols.map((c) => c.getBoundingClientRect().left - left),
      widths: cols.map((c) => (c.offsetParent ? c.getBoundingClientRect().width - 1 : 0)),
      h: el.clientHeight,
      w: el.clientWidth,
    };
  };
  measure();
  const ro = new ResizeObserver(measure);
  ro.observe(el);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; start(); });
  io.observe(el);
  document.addEventListener('visibilitychange', start);
  still.addEventListener('change', start);
  el.addEventListener('pointermove', onMove, { passive: true });
  el.addEventListener('pointerleave', onLeave);
  start();
}
