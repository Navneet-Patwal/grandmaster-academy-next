// UCI engine wrapper. Works over any transport {send(str), onmessage = fn(str)}.
// Browser: a Web Worker running stockfish.js. Node (tests): a child process.
// All scores are returned from WHITE's point of view: {cp:123} or {mate:3} (mate>0 = White mates).

export class Engine {
  constructor(transport) {
    this.t = transport;
    this.queue = Promise.resolve();
    this.cur = null;          // current search {resolve, onInfo, lines, sign}
    this.waiters = [];
    this.name = 'Stockfish';
    this.t.onmessage = (line) => this._line(String(line).trim());
  }

  _line(l) {
    if (!l) return;
    for (const w of [...this.waiters]) if (w.test(l)) { this.waiters.splice(this.waiters.indexOf(w), 1); w.resolve(l); }
    if (l.startsWith('id name')) this.name = l.slice(8);
    const c = this.cur;
    if (!c) return;
    if (l.startsWith('info') && l.includes(' pv ') && l.includes(' score ')) {
      const g = (k) => { const m = l.match(new RegExp('\\b' + k + ' (-?\\d+)')); return m ? +m[1] : null; };
      const mpv = g('multipv') || 1, depth = g('depth');
      const sm = l.match(/score (cp|mate) (-?\d+)/);
      const v = +sm[2] * c.sign;
      const bound = /\b(lowerbound|upperbound)\b/.test(l);
      const pv = l.split(' pv ')[1].split(' ');
      if (bound && c.lines[mpv - 1]) return;
      c.lines[mpv - 1] = { multipv: mpv, depth, seldepth: g('seldepth'), nodes: g('nodes'), score: sm[1] === 'cp' ? { cp: v } : { mate: v }, pv };
      if (c.onInfo) c.onInfo(c.lines.filter(Boolean), depth);
    } else if (l.startsWith('bestmove')) {
      const best = l.split(' ')[1];
      this.cur = null;
      c.resolve({ lines: c.lines.filter(Boolean), bestmove: best });
    }
  }

  _wait(re) { return new Promise((resolve) => this.waiters.push({ test: (l) => re.test(l), resolve })); }
  send(s) { this.t.send(s); }

  async init() {
    const u = this._wait(/^uciok/); this.send('uci'); await u;
    this.send('setoption name Hash value 32');
    const r = this._wait(/^readyok/); this.send('isready'); await r;
    return this.name;
  }

  setOption(name, value) { this.send(`setoption name ${name} value ${value}`); }
  newGame() { this.send('ucinewgame'); }

  stop() { if (this.cur) this.send('stop'); }

  // opts: {fen, depth, movetime, multipv, searchmoves:[uci], onInfo(lines, depth)}
  analyze(opts) {
    const run = async () => {
      const fen = opts.fen;
      const sign = fen.split(' ')[1] === 'w' ? 1 : -1;
      this.setStrength(opts.elo || null);
      this.setOption('MultiPV', opts.multipv || 1);
      this.send('position fen ' + fen);
      let go = 'go';
      if (opts.movetime) go += ' movetime ' + opts.movetime; else go += ' depth ' + (opts.depth || 14);
      // searchmoves must come LAST: Stockfish treats every following token as a move
      if (opts.searchmoves && opts.searchmoves.length) go += ' searchmoves ' + opts.searchmoves.join(' ');
      return new Promise((resolve) => {
        this.cur = { resolve, onInfo: opts.onInfo, lines: [], sign };
        this.send(go);
      });
    };
    // serialise: stop whatever is running, then queue
    if (this.cur) this.send('stop');
    this.queue = this.queue.then(run, run);
    return this.queue;
  }

  // Play strength: level 0..20 maps to Skill Level; null = full strength
  setStrength(elo) {
    if (!elo) { this.setOption('UCI_LimitStrength', 'false'); return; }
    this.setOption('UCI_LimitStrength', 'true');
    this.setOption('UCI_Elo', Math.max(1320, Math.min(3190, elo)));
  }
}

// ---- browser transport ----
export function workerTransport(url) {
  const w = new Worker(url);
  const t = { send: (s) => w.postMessage(s), onmessage: null, worker: w };
  w.onmessage = (e) => t.onmessage && t.onmessage(typeof e.data === 'string' ? e.data : e.data?.data ?? '');
  return t;
}

// Try wasm first, then fall back to the slow asm.js build.
export async function startBrowserEngine(base = '/engine/') {
  const tries = ['stockfish-19-lite-single.js', 'stockfish-19-asm.js'];
  for (const f of tries) {
    try {
      const t = workerTransport(base + f);
      const e = new Engine(t);
      const name = await Promise.race([e.init(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 12000))]);
      e.name = name + (f.includes('asm') ? ' (asm.js)' : '');
      return e;
    } catch (err) { /* try next */ }
  }
  throw new Error('No chess engine could be started in this browser.');
}
