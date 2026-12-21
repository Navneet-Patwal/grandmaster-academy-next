// Floating "Move guide": explains what the last move (by either side) does, and what the best move is now.
import { Chess } from './chess.js';
import { moveEffects, explainMove, sanOf, fmtScore } from './explain.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ICON = { main: '▸', check: '♚', warn: '⚠', threat: '⚔', safe: '🛡', plan: '✦' };
const store = { get(k, d) { try { const v = localStorage.getItem('gma.guide.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('gma.guide.' + k, JSON.stringify(v)); } catch {} } };
const moveNo = (fen) => { const t = fen.split(' '); const n = +t[5] || 1; return t[1] === 'w' ? n + '.' : n + '…'; };
const list = (bullets) => `<ul class="mw-list">${bullets.map((b) => `<li class="k-${b.kind}"><span class="ic">${ICON[b.kind] || '•'}</span><span>${esc(b.text)}</span></li>`).join('')}</ul>`;

export const bulletList = list;
export class Guide {
  constructor({ onShowBest } = {}) {
    this.onShowBest = onShowBest; this.tab = 'last'; this.last = null; this.hist = []; this.sel = 0; this.best = null; this.bestMsg = ''; this.closed = store.get('closed', false); this.min = store.get('min', false);
    const root = document.createElement('div'); root.className = 'mw'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Move guide'); root.hidden = true;
    root.innerHTML = `<div class="mw-head"><span class="mw-grip" aria-hidden="true">⠿</span><b>Move guide</b>
      <div class="mw-tabs"><button data-t="last" class="on">Last move</button><button data-t="best">Best now</button></div>
      <button class="mw-b" data-a="min" title="Minimise" aria-label="Minimise">–</button><button class="mw-b" data-a="x" title="Close" aria-label="Close">✕</button></div>
      <div class="mw-body"></div>`;
    const fab = document.createElement('button'); fab.className = 'mw-fab'; fab.hidden = true; fab.innerHTML = '💡 Move guide<i></i>';
    document.body.append(root, fab); this.root = root; this.fab = fab; this.body = root.querySelector('.mw-body');
    root.addEventListener('click', (e) => this._click(e)); fab.onclick = () => this.open();
    this._drag(root.querySelector('.mw-head'));
    const pos = store.get('pos', null); if (pos) this._pos(pos.left, pos.top);
    this.root.classList.toggle('min', this.min); this._render();
  }
  _pos(left, top) {
    const r = this.root; const w = r.offsetWidth || 380, h = r.offsetHeight || 200;
    left = Math.max(8, Math.min(window.innerWidth - Math.min(w, 120), left)); top = Math.max(8, Math.min(window.innerHeight - 60, top));
    r.style.left = left + 'px'; r.style.top = top + 'px'; r.style.right = 'auto'; r.style.bottom = 'auto';
  }
  _drag(head) {
    let d = null;
    head.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; const r = this.root.getBoundingClientRect(); d = { dx: e.clientX - r.left, dy: e.clientY - r.top }; head.setPointerCapture(e.pointerId); this.root.classList.add('drag'); });
    head.addEventListener('pointermove', (e) => { if (d) this._pos(e.clientX - d.dx, e.clientY - d.dy); });
    const end = () => { if (!d) return; d = null; this.root.classList.remove('drag'); const r = this.root.getBoundingClientRect(); store.set('pos', { left: Math.round(r.left), top: Math.round(r.top) }); };
    head.addEventListener('pointerup', end); head.addEventListener('pointercancel', end);
  }
  _click(e) {
    const t = e.target.closest('[data-t]'); if (t) { this.tab = t.dataset.t; this._render(); return; }
    const s = e.target.closest('[data-s]'); if (s) { this.sel = +s.dataset.s; this._render(); return; }
    const a = e.target.closest('[data-a]'); if (!a) return;
    if (a.dataset.a === 'min') { this.min = !this.min; store.set('min', this.min); this.root.classList.toggle('min', this.min); }
    else if (a.dataset.a === 'x') { this.closed = true; store.set('closed', true); this._visibility(); }
    else if (a.dataset.a === 'show' && this.best && this.onShowBest) this.onShowBest(this.best.top);
  }
  open() { this.closed = false; store.set('closed', false); this.min = false; this.root.classList.remove('min'); this.fab.classList.remove('ping'); this._visibility(); }
  _visibility() { const show = !this.closed && !!(this.last || this.best); this.root.hidden = !show; this.fab.hidden = show || !(this.last || this.best); }
  reset() { this.last = null; this.hist = []; this.sel = 0; this.best = null; this.bestMsg = ''; this.tab = 'last'; this._render(); this._visibility(); }
  hide() { this.root.hidden = true; this.fab.hidden = true; }

  // ctx: {fen (position BEFORE the move), uci, who, cpu}
  setLast(ctx) {
    if (!ctx) { this.last = null; this.hist = []; this.sel = 0; this._render(); this._visibility(); return null; }
    let eff; try { eff = moveEffects(ctx.fen, ctx.uci); } catch (e) { console.error(e); return null; }
    const side = ctx.fen.split(' ')[1];
    this.last = { key: ctx.fen + '|' + ctx.uci, fen: ctx.fen, uci: ctx.uci, san: eff.san, side, who: ctx.who || '', cpu: !!ctx.cpu, num: moveNo(ctx.fen), bullets: eff.bullets, verdict: ctx.verdict || null };
    if (ctx.focus === false) this.hist = []; // stepping through a game: just the move on the board
    this.hist.unshift(this.last); this.hist = this.hist.slice(0, 2); this.sel = 0;
    if (this.tab !== 'last' && ctx.focus !== false) this.tab = 'last';
    this._render(); this._visibility(); if (this.closed) this.fab.classList.add('ping');
    return this.last.key;
  }
  setVerdict(key, html) { const h = this.hist.find((x) => x.key === key); if (h) { h.verdict = html; if (this.tab === 'last') this._render(); } }
  setBest(ctx) { // ctx: {fen, lines}
    if (!ctx || !ctx.lines?.length) return; let ex; try { ex = explainMove(ctx.fen, ctx.lines[0], ctx.lines.slice(1)); } catch (e) { console.error(e); return; }
    const top = ctx.lines[0].pv[0]; const eff = moveEffects(ctx.fen, top);
    const alts = ctx.lines.slice(1, 3).map((l) => { const fx = moveEffects(ctx.fen, l.pv[0]); const k = fx.bullets.find((b) => b.kind !== 'main') || fx.bullets[0]; return { san: fx.san, score: fmtScore(l.score), note: k ? k.text : '' }; });
    this.best = { fen: ctx.fen, side: ctx.fen.split(' ')[1], num: moveNo(ctx.fen), ex, eff, top: { from: top.slice(0, 2), to: top.slice(2, 4) }, alts }; this.bestMsg = '';
    if (this.tab === 'best') this._render(); this._visibility();
  }
  setBestMessage(msg) { this.best = null; this.bestMsg = msg; if (this.tab === 'best') this._render(); this._visibility(); }

  _render() {
    this.root.querySelectorAll('[data-t]').forEach((b) => b.classList.toggle('on', b.dataset.t === this.tab));
    let h = '';
    if (this.tab === 'last') {
      const L = this.hist[this.sel] || this.last;
      if (!L) h = '<div class="mw-empty">Make a move (or step through a game) and I will explain exactly what that move does — for both sides.</div>';
      else {
        const sn = L.side === 'w' ? 'White' : 'Black';
        const chips = this.hist.length > 1 ? `<div class="mw-hist">${this.hist.map((x, i) => `<button data-s="${i}" class="${i === this.sel ? 'on' : ''}"><span class="dot ${x.side}"></span>${esc(x.cpu ? 'CPU' : x.who && x.who !== 'You' ? x.who : 'You')} ${esc(x.san)}</button>`).join('')}</div>` : '';
        h = `${chips}<div class="mw-who"><span class="dot ${L.side}"></span><span><b>${esc(sn)}</b>${L.who ? ` · ${esc(L.who)}` : ''} played</span><span class="sn">${esc(L.san)}</span><small>move ${esc(L.num)}</small></div>
        <div class="mw-sec">What this move does</div>${list(L.bullets)}
        <div class="mw-sec">Was it a good choice?</div><div class="mw-verdict">${L.verdict || '<div class="mw-wait"><i></i>Judging this move with the engine…</div>'}</div>`;
      }
    } else {
      const B = this.best;
      if (!B) h = `<div class="mw-empty">${esc(this.bestMsg || 'Waiting for the engine to find the best move…')}</div>`;
      else {
        const sn = B.side === 'w' ? 'White' : 'Black';
        h = `<div class="mw-who"><span class="dot ${B.side}"></span><span>Best for <b>${sn}</b> now</span><small>move ${esc(B.num)}</small></div>
        <div class="mw-best"><span class="sn big">${esc(B.ex.san)}</span><span class="chip">${esc(B.ex.scoreText)}</span></div>
        <div class="mw-note">${esc(B.ex.headline)} — ${esc(B.ex.evalText.toLowerCase())}.</div>
        <div class="mw-sec">Why it is best</div><ul class="mw-list">${B.ex.reasons.map((r) => `<li class="k-plan"><span class="ic">✦</span><span>${esc(r)}</span></li>`).join('')}</ul>
        <div class="mw-sec">Exactly what it does</div>${list(B.eff.bullets.slice(0, 5))}
        ${B.alts.length ? `<div class="mw-sec">Other candidates</div><div class="mw-alts">${B.alts.map((a) => `<div><b>${esc(a.san)}</b> <span class="muted">${esc(a.score)}</span><div class="small">${esc(a.note)}</div></div>`).join('')}</div>` : ''}
        <button class="btn sm" data-a="show" style="margin-top:12px">Show it on the board</button>`;
      }
    }
    this.body.innerHTML = h;
  }
}
