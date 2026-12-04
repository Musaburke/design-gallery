// Drives one journey timeline inside its scrolling box: the scroll slides the stops past a fixed centre ring,
// lights the stop you are on, earns its skills, and tells the starfield behind it how hard to rush.

const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

/** Stars in three depth layers that stream past as streaks while `warp` is high, and pulse when kicked. */
function starfield(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  const WARP_LAYER = [0.5, 1, 1.8], STREAK = [14, 36, 80], SIZE = [0.7, 1.1, 1.6];
  let w = 0, h = 0, stars: { x: number; y: number; layer: number; a: number; phase: number }[] = [];
  let warpS = 0, pos = 0, kick = -1e9;
  const size = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    w = canvas.clientWidth; h = canvas.clientHeight;
    if (!w || !h) return;
    canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round((w * h) / 5200);
    stars = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h, layer: Math.random() < 0.5 ? 0 : Math.random() < 0.7 ? 1 : 2, a: 0.25 + Math.random() * 0.5, phase: Math.random() * 6.3 }));
  };
  size();
  new ResizeObserver(size).observe(canvas);
  return {
    kick() { kick = performance.now(); },
    frame(now: number, target: number) {
      warpS += (target - warpS) * (target > warpS ? 0.3 : 0.06); // kicks in almost at once, eases off slowly
      pos += warpS * 9;
      const extra = now >= kick ? Math.exp(-(now - kick) / 500) * 2 : 0;
      ctx.clearRect(0, 0, w, h);
      const streaks = warpS > 0.04;
      ctx.fillStyle = '#f4efe4';
      for (const s of stars) {
        const y = (((s.y - pos * WARP_LAYER[s.layer]!) % h) + h) % h;
        ctx.globalAlpha = Math.min(0.95, s.a * (0.7 + 0.3 * Math.sin(now * 0.0015 + s.phase)) * (1 + extra));
        ctx.beginPath(); ctx.arc(s.x, y, SIZE[s.layer]!, 0, Math.PI * 2); ctx.fill();
      }
      if (streaks) {
        ctx.beginPath();
        for (const s of stars) { const y = (((s.y - pos * WARP_LAYER[s.layer]!) % h) + h) % h; ctx.moveTo(s.x, y); ctx.lineTo(s.x, y + STREAK[s.layer]! * warpS); }
        ctx.globalAlpha = 0.3 * warpS; ctx.strokeStyle = '#f4efe4'; ctx.lineWidth = 1; ctx.stroke();
      }
      ctx.globalAlpha = 1;
      return Math.abs(target - warpS) > 0.002 || extra > 0.01;
    },
  };
}

export function mountJourney(root: HTMLElement, opts: { autoplay: boolean }) {
  const sc = root.querySelector<HTMLElement>('.jt-scroller')!;
  const items = [...root.querySelectorAll<HTMLElement>('[data-node]')];
  const cards = items.map((el) => el.querySelector<HTMLElement>('[data-card]')!);
  const tales = items.map((el) => el.querySelector<HTMLElement>('[data-tale]'));
  const chips = [...root.querySelectorAll<HTMLElement>('[data-chip]')];
  const era = root.querySelector<HTMLElement>('[data-era]')!, ghost = root.querySelector<HTMLElement>('[data-ghost]')!;
  const stars = starfield(root.querySelector<HTMLCanvasElement>('.jt-stars')!);
  const M = items.length, k = (M - 1) / 6;
  root.classList.add('pinned');

  // Between two stops the field rushes; landed on one, it settles. It also builds just before the last stop.
  const between = (f: number) => smooth((Math.abs(f - Math.round(f)) - 0.04) / 0.14);
  const warpFor = (f: number) => {
    const peak = M - 1 - 0.4 * k;
    if (f < peak) return smooth((f - (peak - 1.8 * k)) / (1.8 * k));
    return Math.max(0, 1 - (f - peak) / (0.4 * k));
  };

  let last = -1, warp = 0, idle = 0, visible = false, raf = 0;
  const update = () => {
    const total = sc.scrollHeight - sc.clientHeight;
    const f = (total > 0 ? Math.min(1, Math.max(0, sc.scrollTop / total)) : 0) * (M - 1);
    items.forEach((el, i) => {
      const d = i - f;
      el.style.setProperty('--d', d.toFixed(3));
      el.style.setProperty('--ad', Math.min(Math.abs(d), 3).toFixed(3));
    });
    const a = Math.round(f);
    if (a !== last) {
      items.forEach((el, i) => {
        el.classList.toggle('active', i === a);
        el.classList.toggle('past', i < a);
        cards[i]!.inert = i !== a;
        if (tales[i]) tales[i]!.inert = i !== a;
      });
      chips.forEach((c) => {
        const on = a >= Number(c.dataset.at);
        // A chip earned at this stop flashes in the stop's colour, then settles.
        if (on && !c.classList.contains('on') && Number(c.dataset.at) === a) {
          c.style.setProperty('--flash', items[a]!.dataset.hue ?? '');
          c.classList.add('fresh');
          setTimeout(() => c.classList.remove('fresh'), 1400);
        }
        c.classList.toggle('on', on);
      });
      const date = items[a]!.dataset.date ?? '';
      era.textContent = date;
      ghost.textContent = date.split(' ').pop() ?? '';
      for (const el of [era, ghost]) { el.classList.remove('tick'); void el.offsetWidth; el.classList.add('tick'); }
      root.style.setProperty('--hue', items[a]!.dataset.hue ?? '');
      root.classList.toggle('at-end', a === M - 1);
      if (a === M - 1 && last >= 0) stars.kick(); // the last star ignites: the field pulses
      last = a;
    }
    const end = warpFor(f);
    warp = Math.max(end, between(f));
    clearTimeout(idle);
    idle = window.setTimeout(() => { warp = end; wake(); }, 260); // stopped scrolling: only the end build-up stays
    wake();
  };

  // The star loop runs only while the box is on screen and something is still moving.
  const loop = (now: number) => {
    raf = 0;
    const busy = stars.frame(now, warp);
    if (visible && !document.hidden && (busy || warp > 0)) raf = requestAnimationFrame(loop);
  };
  function wake() { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(loop); }
  new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; if (visible) { stars.frame(performance.now(), warp); wake(); } }).observe(root);
  document.addEventListener('visibilitychange', wake);

  let ticking = false;
  sc.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(() => { ticking = false; update(); }); } }, { passive: true });
  sc.addEventListener('scrollend', () => { last = -1; update(); }); // settle: redraw the stop you landed on
  new ResizeObserver(update).observe(sc);
  update();

  if (!opts.autoplay) return;
  // In a grid card: glide down from stop to stop, holding on each, then return to the start.
  let i = 0, timer = 0;
  const go = () => {
    const total = sc.scrollHeight - sc.clientHeight;
    i = (i + 1) % M;
    sc.scrollTo({ top: (total * i) / (M - 1), behavior: i === 0 ? 'instant' : 'smooth' });
    timer = window.setTimeout(go, i === M - 1 ? 3200 : 2200);
  };
  return {
    play(on: boolean) { clearTimeout(timer); if (on) timer = window.setTimeout(go, 1600); },
  };
}
