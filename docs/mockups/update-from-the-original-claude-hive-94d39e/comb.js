// Home's comb, as Martin's c4101dd and 8146b8c draw it: a Game of Life on pointy-top hexagonal cells, fixed behind the
// whole window while nothing waits for you, fading into the page at the window's edges. The rules, speed, cell size and
// click are his (combLife.ts, Comb.tsx); only the colours change, to the Instrument's ink over its plane.
//   A live cell stays with 2 to 4 live neighbours; an empty one is born with exactly 4.
//   38% start alive; a stall (nothing alive, or a repeat of the last 12 generations) reseeds 20% after 4 s.
//   A click on bare background wakes the cell's 6 neighbours at 60% and the 12 beyond at 12%.
//   A generation every 1400 ms; a cell grows in from 40% and fades over 70% of a generation; its colour moves from
//   "new" to "old" over its first 5 generations.

const Comb = (() => {
  const START_FRACTION = 0.38;
  const RESEED_FRACTION = 0.2;
  const HISTORY = 12;
  const CLICK_NEAR = 0.6;
  const CLICK_RING = 0.12;
  const MAX_AGE = 5;
  const MARGIN = 2;
  const FADE_SHARE = 0.7;
  const CELL_FILL = 0.8;
  const CELL_ROUND = 0.18;
  const START_SCALE = 0.4;
  const STALL_MS = 4000;

  let canvas = null;
  let ctx = null;
  let grid = null;
  let timer = null;
  let raf = null;
  let stallTimer = null;
  let look = null;
  let changeStart = 0;
  let from = null; // per cell: presence and shade at the start of the change
  let to = null;

  const smooth = (x) => {
    const t = Math.min(1, Math.max(0, x));
    return t * t * (3 - 2 * t);
  };
  const shadeOf = (age) => (age <= 1 ? 0 : Math.min(1, (age - 1) / (MAX_AGE - 1)));

  /** A token's colour as [r, g, b], resolved through a probe so color-mix() and var() work. */
  function rgb(token) {
    const probe = document.createElement("i");
    probe.style.color = `var(${token})`;
    probe.style.display = "none";
    document.body.appendChild(probe);
    const v = getComputedStyle(probe).color;
    probe.remove();
    let m = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(v);
    if (m) return [+m[1], +m[2], +m[3]];
    m = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(v);
    if (m) return [m[1] * 255, m[2] * 255, m[3] * 255];
    return [128, 128, 128];
  }

  function readLook() {
    const css = getComputedStyle(document.documentElement);
    const size = parseFloat(css.getPropertyValue("--comb-cell-size")) || 13;
    const generation = parseFloat(css.getPropertyValue("--comb-generation")) || 1400;
    const cell = rgb("--comb-cell");
    const fresh = rgb("--comb-new");
    const old = rgb("--comb-old");
    const ramp = Array.from({ length: 16 }, (_, k) => {
      const t = k / 15;
      const c = fresh.map((v, i) => Math.round(v + (old[i] - v) * t));
      return `rgb(${c.join(",")})`;
    });
    return { size, generation, cell: `rgb(${cell.map(Math.round).join(",")})`, ramp };
  }

  function createGrid(cols, rows) {
    const c = Math.max(3, cols);
    const r = Math.max(4, rows + (rows % 2));
    const neighbours = new Int32Array(c * r * 6);
    for (let y = 0; y < r; y++) {
      for (let x = 0; x < c; x++) {
        const odd = y % 2 === 1;
        const d = [
          [-1, 0], [1, 0],
          odd ? [0, -1] : [-1, -1], odd ? [1, -1] : [0, -1],
          odd ? [0, 1] : [-1, 1], odd ? [1, 1] : [0, 1],
        ];
        d.forEach(([dx, dy], k) => {
          const nx = (x + dx + c) % c;
          const ny = (y + dy + r) % r;
          neighbours[(y * c + x) * 6 + k] = ny * c + nx;
        });
      }
    }
    return { cols: c, rows: r, ages: new Uint8Array(c * r), neighbours, history: [] };
  }

  function hash(g) {
    let h = 2166136261;
    for (let i = 0; i < g.ages.length; i++) if (g.ages[i]) h = Math.imul(h ^ i, 16777619);
    return h >>> 0;
  }

  function stalled(g) {
    if (!g.ages.some((a) => a > 0)) return true;
    const h = hash(g);
    return g.history.includes(h);
  }

  function step(g) {
    g.history.push(hash(g));
    if (g.history.length > HISTORY) g.history.shift();
    const next = new Uint8Array(g.ages.length);
    for (let i = 0; i < g.ages.length; i++) {
      let live = 0;
      for (let k = i * 6; k < i * 6 + 6; k++) if (g.ages[g.neighbours[k]] > 0) live++;
      const age = g.ages[i];
      if (age > 0) {
        if (live >= 2 && live <= 4) next[i] = Math.min(MAX_AGE, age + 1);
      } else if (live === 4) next[i] = 1;
    }
    g.ages.set(next);
  }

  function seed(g, fraction) {
    for (let i = 0; i < g.ages.length; i++) if (!g.ages[i] && Math.random() < fraction) g.ages[i] = 1;
    g.history = [];
  }

  function centre(i) {
    const s = look.size;
    const w = Math.sqrt(3) * s;
    const x = i % grid.cols;
    const y = Math.floor(i / grid.cols);
    return [(x - MARGIN) * w + (y % 2 ? w / 2 : 0), (y - MARGIN) * 1.5 * s];
  }

  function trace(x, y, radius) {
    const round = radius * CELL_ROUND;
    const cx = (k) => x + radius * Math.cos((Math.PI / 3) * k - Math.PI / 2);
    const cy = (k) => y + radius * Math.sin((Math.PI / 3) * k - Math.PI / 2);
    ctx.moveTo((cx(5) + cx(0)) / 2, (cy(5) + cy(0)) / 2);
    for (let k = 0; k < 6; k++) ctx.arcTo(cx(k), cy(k), cx((k + 1) % 6), cy((k + 1) % 6), round);
  }

  /** Marks where each cell is heading, starting a change from where it is now. */
  function retarget(now) {
    const p = progress(now);
    const n = grid.ages.length;
    const nextFrom = new Float32Array(n * 2);
    const nextTo = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const cp = from[i * 2] + (to[i * 2] - from[i * 2]) * smooth(p);
      const cs = from[i * 2 + 1] + (to[i * 2 + 1] - from[i * 2 + 1]) * smooth(p);
      nextFrom[i * 2] = cp;
      nextFrom[i * 2 + 1] = cs;
      const age = grid.ages[i];
      nextTo[i * 2] = age > 0 ? 1 : 0;
      nextTo[i * 2 + 1] = age > 0 ? shadeOf(age) : cs;
    }
    from = nextFrom;
    to = nextTo;
    changeStart = now;
  }

  const progress = (now) => Math.min(1, (now - changeStart) / (FADE_SHARE * look.generation));

  function draw(now) {
    if (!ctx) return;
    const p = smooth(progress(now));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const radius = look.size * CELL_FILL;
    ctx.beginPath();
    for (let i = 0; i < grid.ages.length; i++) {
      const [x, y] = centre(i);
      trace(x, y, radius);
    }
    ctx.fillStyle = look.cell;
    ctx.fill();
    for (let i = 0; i < grid.ages.length; i++) {
      const pres = from[i * 2] + (to[i * 2] - from[i * 2]) * p;
      if (pres <= 0.01) continue;
      const shade = from[i * 2 + 1] + (to[i * 2 + 1] - from[i * 2 + 1]) * p;
      const [x, y] = centre(i);
      ctx.globalAlpha = pres;
      ctx.fillStyle = look.ramp[Math.round(Math.min(1, Math.max(0, shade)) * 15)];
      ctx.beginPath();
      trace(x, y, radius * (START_SCALE + (1 - START_SCALE) * pres));
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (progress(now) < 1) raf = requestAnimationFrame(draw);
    else raf = null;
  }

  function kick() {
    if (raf === null) raf = requestAnimationFrame(draw);
  }

  function tick() {
    step(grid);
    retarget(performance.now());
    kick();
    if (stalled(grid) && stallTimer === null) {
      stallTimer = setTimeout(() => {
        stallTimer = null;
        seed(grid, RESEED_FRACTION);
        retarget(performance.now());
        kick();
      }, STALL_MS);
    }
  }

  function build() {
    look = readLook();
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = w;
    canvas.height = h;
    const cols = Math.ceil(w / (Math.sqrt(3) * look.size)) + MARGIN * 2 + 1;
    const rows = Math.ceil(h / (1.5 * look.size)) + MARGIN * 2 + 1;
    grid = createGrid(cols, rows);
    seed(grid, START_FRACTION);
    const n = grid.ages.length;
    from = new Float32Array(n * 2);
    to = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      from[i * 2] = 0;
      from[i * 2 + 1] = 0;
      to[i * 2] = grid.ages[i] ? 1 : 0;
      to[i * 2 + 1] = 0;
    }
    changeStart = performance.now();
  }

  /** Mounts the comb in `host` (a fixed box behind the page); `still` draws one picture with no motion. */
  function mount(host, { still = false } = {}) {
    unmount();
    canvas = document.createElement("canvas");
    canvas.className = "comb__layer";
    host.appendChild(canvas);
    ctx = canvas.getContext("2d");
    build();
    if (still) {
      for (let k = 0; k < 30; k++) step(grid);
      for (let i = 0; i < grid.ages.length; i++) {
        from[i * 2] = to[i * 2] = grid.ages[i] ? 1 : 0;
        from[i * 2 + 1] = to[i * 2 + 1] = shadeOf(grid.ages[i]);
      }
      draw(performance.now());
      return;
    }
    kick();
    timer = setInterval(tick, look.generation);
  }

  /** A click on bare background, in window coordinates: a small cluster wakes there. */
  function click(x, y) {
    if (!grid || !timer) return;
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < grid.ages.length; i++) {
      const [cx, cy] = centre(i);
      const d = (cx - x) ** 2 + (cy - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    const near = Array.from(grid.neighbours.subarray(best * 6, best * 6 + 6));
    const ringCells = new Set();
    for (const c of near) for (const r of grid.neighbours.subarray(c * 6, c * 6 + 6)) if (r !== best && !near.includes(r)) ringCells.add(r);
    grid.ages[best] = grid.ages[best] || 1;
    for (const c of near) if (!grid.ages[c] && Math.random() < CLICK_NEAR) grid.ages[c] = 1;
    for (const c of ringCells) if (!grid.ages[c] && Math.random() < CLICK_RING) grid.ages[c] = 1;
    grid.history = [];
    retarget(performance.now());
    kick();
  }

  function recolor() {
    if (!grid) return;
    const keep = grid;
    look = { ...readLook() };
    grid = keep;
    kick();
  }

  function unmount() {
    clearInterval(timer);
    clearTimeout(stallTimer);
    if (raf !== null) cancelAnimationFrame(raf);
    timer = stallTimer = raf = null;
    canvas?.remove();
    canvas = ctx = grid = null;
  }

  return { mount, unmount, click, recolor, mounted: () => canvas !== null };
})();
