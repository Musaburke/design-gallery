// Messages travelling between the parts of a system, one after another, along drawn lines. Each one can be
// selected to pause the flow and say what it is. Placeholder sequence: swap in your own hops.

interface Hop { from: 'you' | 'dns' | 'srv'; to: 'you' | 'dns' | 'srv'; tone: string; tech: string; plain: string; tip: string }

// One visit to a website, in order.
const SEQ: Hop[] = [
  { from: 'you', to: 'dns', tone: 'dns', tech: 'DNS query', plain: 'Where is it?', tip: 'A DNS question: “What is the number for example.com?”' },
  { from: 'dns', to: 'you', tone: 'dns', tech: 'DNS answer', plain: 'Here it is', tip: 'The answer: example.com lives at 203.0.113.10.' },
  { from: 'you', to: 'srv', tone: 'tcp', tech: 'SYN', plain: 'Hello?', tip: 'TCP SYN: “Can we connect?” The first of three hello messages.' },
  { from: 'srv', to: 'you', tone: 'tcp', tech: 'SYN-ACK', plain: 'Yes, hello', tip: 'TCP SYN-ACK: the server agrees and says hello back.' },
  { from: 'you', to: 'srv', tone: 'http', tech: 'GET /', plain: 'Page please', tip: 'An HTTP request for the page, in plain text anyone could read.' },
  { from: 'srv', to: 'you', tone: 'http', tech: '301', plain: 'Go elsewhere', tip: 'A redirect: “Use the secure address instead.”' },
  { from: 'you', to: 'srv', tone: 'tls', tech: 'ClientHello', plain: 'Secret chat?', tip: 'TLS ClientHello: asking to set up a secret code. It still names the site.' },
  { from: 'srv', to: 'you', tone: 'tls', tech: 'ServerHello', plain: 'Agreed', tip: 'TLS ServerHello: the code is agreed. Everything after this is scrambled.' },
  { from: 'srv', to: 'you', tone: 'tls', tech: 'App data', plain: 'Scrambled', tip: 'Encrypted data: the page itself, unreadable to anyone on the way.' },
];

// Where each line meets each place, in the drawing's own units (viewBox 600 x 560).
const ENDS: Record<string, [number, number]> = { 'you-dns': [150, 352], 'dns-you': [410, 168], 'you-srv': [190, 392], 'srv-you': [410, 398] };
/** Where a message sets off from place a towards b: a little way along the line, clear of the drawing. */
const point = (a: string, b: string): [number, number] => {
  const p = ENDS[`${a}-${b}`], q = ENDS[`${b}-${a}`];
  return [p[0] + (q[0] - p[0]) * 0.12, p[1] + (q[1] - p[1]) * 0.12];
};

export function startFlow(fig: HTMLElement, reduce: boolean) {
  const svg = fig.querySelector<SVGSVGElement>('.mf-art')!;
  const layer = fig.querySelector<HTMLElement>('[data-slot="packets"]')!;
  const tip = fig.querySelector<HTMLElement>('[data-slot="tip"]')!;
  const anims = new Set<Animation>();
  layer.replaceChildren();
  tip.hidden = true;
  let i = 0, timer = 0, held = false, stopped = false, tipTimer = 0;

  const chips = SEQ.map((h, k) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.dataset.tone = h.tone;
    b.setAttribute('aria-label', `${h.tech}: ${h.tip}`);
    const plain = document.createElement('span'); plain.dataset.v = 'simple'; plain.textContent = h.plain;
    const tech = document.createElement('span'); tech.dataset.v = 'tech'; tech.textContent = h.tech;
    b.append(plain, tech);
    b.addEventListener('click', (e) => { e.stopPropagation(); show(k); });
    layer.append(b);
    return b;
  });

  /** A point of the drawing in pixels inside the figure, centred for an element of size w x h. */
  function px([x, y]: [number, number], w: number, h: number) {
    const r = svg.getBoundingClientRect(), f = fig.getBoundingClientRect();
    const vb = svg.viewBox.baseVal;
    const s = Math.min(r.width / vb.width, r.height / vb.height);
    const ox = r.left - f.left + (r.width - vb.width * s) / 2, oy = r.top - f.top + (r.height - vb.height * s) / 2;
    return { x: ox + (x - vb.x) * s - w / 2, y: oy + (y - vb.y) * s - h / 2 };
  }

  function fly(k: number) {
    const h = SEQ[k], el = chips[k];
    const w = el.offsetWidth, hh = el.offsetHeight;
    const a = px(point(h.from, h.to), w, hh), b = px(point(h.to, h.from), w, hh);
    const anim = el.animate([
      { transform: `translate3d(${a.x}px, ${a.y}px, 0)`, opacity: 0 },
      { opacity: 1, offset: 0.06 },
      { opacity: 1, offset: 0.94 },
      { transform: `translate3d(${b.x}px, ${b.y}px, 0)`, opacity: 0 },
    ], { duration: 2200, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', fill: 'both' });
    anims.add(anim);
    anim.onfinish = () => { anims.delete(anim); anim.cancel(); };
  }

  function next() {
    if (stopped || held) return;
    fly(i);
    const prev = SEQ[i];
    i = (i + 1) % SEQ.length;
    // A message leaving where the last one lands waits for it, so two never sit on the same spot.
    timer = window.setTimeout(next, i === 0 ? 3200 : SEQ[i].from === prev.to ? 2300 : 1300);
  }

  /** Reduced motion: every message rests halfway along its line, still selectable. */
  function still() {
    const seen: Record<string, number> = {};
    SEQ.forEach((h, k) => {
      const key = h.from === 'you' ? `you-${h.to}` : `you-${h.from}`;
      const n = (seen[key] = (seen[key] ?? 0) + 1);
      if (n > 2) { chips[k].hidden = true; return; }
      const el = chips[k], w = el.offsetWidth, hh = el.offsetHeight;
      const a = point('you', key.slice(4)), b = point(key.slice(4), 'you');
      const t = n === 1 ? 0.38 : 0.66;
      const p = px([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], w, hh);
      el.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)`;
      el.style.opacity = '1';
    });
  }

  function show(k: number) {
    held = true;
    clearTimeout(timer);
    anims.forEach((a) => a.pause());
    chips.forEach((c, j) => c.classList.toggle('is-picked', j === k));
    const r = chips[k].getBoundingClientRect(), f = fig.getBoundingClientRect();
    tip.textContent = SEQ[k].tip;
    tip.hidden = false;
    const tw = tip.offsetWidth;
    tip.style.transform = `translate3d(${Math.max(0, Math.min(f.width - tw, r.left - f.left + r.width / 2 - tw / 2))}px, ${r.bottom - f.top + 10}px, 0)`;
    clearTimeout(tipTimer);
    tipTimer = window.setTimeout(release, 5000);
  }

  function release() {
    if (!held) return;
    held = false;
    tip.hidden = true;
    chips.forEach((c) => c.classList.remove('is-picked'));
    if (reduce) return;
    anims.forEach((a) => a.play());
    timer = window.setTimeout(next, 600);
  }

  const onDoc = () => release();
  const onVis = () => {
    if (document.hidden) { clearTimeout(timer); anims.forEach((a) => a.pause()); }
    else if (!held && !reduce) { anims.forEach((a) => a.play()); clearTimeout(timer); timer = window.setTimeout(next, 600); }
  };
  document.addEventListener('click', onDoc);
  document.addEventListener('visibilitychange', onVis);

  if (reduce) still(); else timer = window.setTimeout(next, 150);

  return {
    stop() {
      stopped = true;
      clearTimeout(timer); clearTimeout(tipTimer);
      anims.forEach((a) => a.cancel());
      document.removeEventListener('click', onDoc);
      document.removeEventListener('visibilitychange', onVis);
    },
  };
}
