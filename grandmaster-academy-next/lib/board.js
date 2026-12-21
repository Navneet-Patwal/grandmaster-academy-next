// Interactive chess board: SVG pieces (no font dependency), drag + click moves, arrows, highlights.
const PIECES = {
  p: `<circle cx="22.5" cy="12.8" r="5.3"/><path d="M17.4 36.5c.3-6.2 2.5-9.6 3.2-14h3.8c.7 4.4 2.9 7.8 3.2 14z"/><rect x="16" y="20.6" width="13" height="3.2" rx="1.6"/><rect x="13" y="36" width="19" height="3.6" rx="1.8"/>`,
  r: `<path d="M13.8 36l1.7-16.8h14l1.7 16.8z"/><path d="M13 10.6h4.2v3h3.2v-3h4.2v3h3.2v-3H32v8.8H13z"/><rect x="12" y="36" width="21" height="3.6" rx="1.8"/>`,
  n: `<path d="M12.4 37c0-6 2-10.6 6.4-14-2.4.3-4.6 1.9-7.3 2.8-.8-2 .9-4.4 2.6-6.8 1.3-1.8 2.8-4.7 5-7.2l-.5-4.7 3.6 2.5c1-.4 2.1-.6 3.2-.6 7 .6 11 7.4 9.5 16.2-.9 4.8-2.1 8.1-1.9 11.8z"/><circle class="dt" cx="21.2" cy="15.2" r="1.1"/><path class="dt" d="M11.9 24.6l2.2-.7"/>`,
  b: `<path d="M22.5 6.6c5.6 4.6 8.2 9.5 5.7 14.6 2.2 2.6 3.2 7.2 2.6 15.3H14.2c-.6-8.100.4-12.700 2.600-15.300-2.500-5.100.1-10 5.700-14.600z"/><circle cx="22.5" cy="6" r="2.3"/><path class="dt" d="M20.4 20.8l5-6.8"/><rect x="12.500" y="36" width="20" height="3.600" rx="1.800"/>`,
  q: `<path d="M10.5 15.5L15 31h15l4.500-15.500-6 6.500-1-11-3.500 10-1.500-11.500-1.500 11.500-3.500-10-1 11z"/><path d="M14.800 31c.5 2.600.5 3.600 0 5.300h15.400c-.5-1.700-.5-2.700 0-5.300z"/><circle cx="10.500" cy="14" r="1.900"/><circle cx="17.500" cy="9.600" r="1.900"/><circle cx="22.500" cy="8" r="1.900"/><circle cx="27.500" cy="9.600" r="1.900"/><circle cx="34.500" cy="14" r="1.900"/><rect x="12.500" y="36" width="20" height="3.600" rx="1.800"/>`,
  k: `<path d="M22.500 14.500C14 14 10.500 22 14 28.500c1.200 2.200.9 5 .3 8h16.400c-.6-3-.9-5.800.3-8 3.500-6.500 0-14.500-8.500-14z"/><rect x="21" y="3.800" width="3" height="11" rx="1.200"/><rect x="17.800" y="7" width="9.400" height="3" rx="1.200"/><path class="dt" d="M17.500 23.500c3-1.500 7.500-1.500 10 0"/><rect x="12.500" y="36" width="20" height="3.600" rx="1.800"/>`,
};
export function pieceSVG(color, type, cls = '') {
  return `<svg class="pc ${color} ${cls}" viewBox="0 0 45 45" aria-hidden="true">${PIECES[type]}</svg>`;
}

const FILES = 'abcdefgh';
export class Board {
  constructor(el, opts = {}) {
    this.el = el; this.opts = opts; this.flipped = false; this.fen = null; this.turn = 'w';
    this.arrows = []; this.marks = {}; this.last = null; this.selected = null; this.interactive = true; this.drag = null;
    el.innerHTML = `<div class="sq-layer"></div><div class="pc-layer"></div><svg class="arrow-layer" viewBox="0 0 800 800"></svg><div class="coords"></div><div class="promo" hidden></div>`;
    this.sqL = el.querySelector('.sq-layer'); this.pcL = el.querySelector('.pc-layer'); this.arL = el.querySelector('.arrow-layer');
    this.coords = el.querySelector('.coords'); this.promo = el.querySelector('.promo');
    el.addEventListener('pointerdown', (e) => this._down(e));
    window.addEventListener('pointermove', (e) => this._move(e));
    window.addEventListener('pointerup', (e) => this._up(e));
    this._buildSquares();
  }
  _buildSquares() {
    this.sqL.innerHTML = '';
    for (let i = 0; i < 64; i++) { const d = document.createElement('div'); d.className = 'sq'; this.sqL.appendChild(d); }
    this._layoutSquares();
  }
  _idx(sq) { const f = FILES.indexOf(sq[0]), r = +sq[1] - 1; return this.flipped ? [7 - f, r] : [f, 7 - r]; } // [col,row] on screen
  _sqAt(col, row) { return this.flipped ? FILES[7 - col] + (row + 1) : FILES[col] + (8 - row); }
  _layoutSquares() {
    [...this.sqL.children].forEach((d, i) => {
      const col = i % 8, row = (i / 8) | 0, sq = this._sqAt(col, row);
      d.dataset.sq = sq; d.className = 'sq ' + ((col + row) % 2 ? 'dark' : 'light');
    });
    let c = '';
    for (let i = 0; i < 8; i++) {
      const f = this.flipped ? FILES[7 - i] : FILES[i], r = this.flipped ? i + 1 : 8 - i;
      c += `<span class="cf ${(i + 7) % 2 ? 'on-d' : 'on-l'}" style="left:${i * 12.5}%">${f}</span><span class="cr ${i % 2 ? 'on-d' : 'on-l'}" style="top:${i * 12.5}%">${r}</span>`;
    }
    this.coords.innerHTML = c;
  }
  setFlipped(f) { this.flipped = !!f; this._layoutSquares(); this.render(); }
  flip() { this.setFlipped(!this.flipped); }
  setInteractive(v) { this.interactive = v; }

  set(fen, { last = null, check = null } = {}) { this.fen = fen; this.turn = fen.split(' ')[1]; this.last = last; this.check = check; this.selected = null; this.legal = []; this.render(); }
  _parse() {
    const out = {}; const rows = this.fen.split(' ')[0].split('/');
    rows.forEach((row, ri) => { let f = 0; for (const ch of row) { if (/\d/.test(ch)) f += +ch; else { out[FILES[f] + (8 - ri)] = { color: ch === ch.toUpperCase() ? 'w' : 'b', type: ch.toLowerCase() }; f++; } } });
    return out;
  }
  render() {
    if (!this.fen) return;
    const pos = this._parse(); this.pos = pos;
    this.pcL.innerHTML = '';
    for (const [sq, p] of Object.entries(pos)) {
      const d = document.createElement('div'); d.className = 'piece'; d.dataset.sq = sq; d.innerHTML = pieceSVG(p.color, p.type);
      this._place(d, sq); this.pcL.appendChild(d);
    }
    this._decorate();
    this._drawArrows();
  }
  _place(d, sq) { const [c, r] = this._idx(sq); d.style.transform = `translate(${c * 100}%, ${r * 100}%)`; }
  _decorate() {
    const sqs = [...this.sqL.children];
    sqs.forEach((d) => { d.classList.remove('last', 'sel', 'legal', 'cap', 'check', 'mk-good', 'mk-bad', 'mk-hint'); });
    const by = {}; sqs.forEach((d) => (by[d.dataset.sq] = d));
    if (this.last) { by[this.last.from]?.classList.add('last'); by[this.last.to]?.classList.add('last'); }
    if (this.check && by[this.check]) by[this.check].classList.add('check');
    if (this.selected) by[this.selected]?.classList.add('sel');
    for (const m of this.legal || []) by[m.to]?.classList.add(this.pos[m.to] ? 'cap' : 'legal');
    for (const [sq, cls] of Object.entries(this.marks)) by[sq]?.classList.add(cls);
  }
  setMarks(marks) { this.marks = marks || {}; this._decorate(); }
  setArrows(arrows) { this.arrows = arrows || []; this._drawArrows(); }
  _center(sq) { const [c, r] = this._idx(sq); return [c * 100 + 50, r * 100 + 50]; }
  _drawArrows() {
    let h = '';
    for (const a of this.arrows) {
      const [x1, y1] = this._center(a.from), [x2, y2] = this._center(a.to);
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len, hw = 17, hl = 34;
      const sx = x1 + ux * 22, sy = y1 + uy * 22, ex = x2 - ux * (hl - 4), ey = y2 - uy * (hl - 4);
      const px = -uy, py = ux;
      h += `<g class="arrow ${a.cls || 'best'}"><line x1="${sx}" y1="${sy}" x2="${ex}" y2="${ey}" stroke-width="15" stroke-linecap="round"/><polygon points="${x2 - ux * 8},${y2 - uy * 8} ${x2 - ux * hl + px * hw},${y2 - uy * hl + py * hw} ${x2 - ux * hl - px * hw},${y2 - uy * hl - py * hw}"/></g>`;
    }
    this.arL.innerHTML = h;
  }

  // --- interaction ---
  _sqFromEvent(e) {
    const r = this.el.getBoundingClientRect(); const col = Math.floor(((e.clientX - r.left) / r.width) * 8), row = Math.floor(((e.clientY - r.top) / r.height) * 8);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null; return this._sqAt(col, row);
  }
  _down(e) {
    if (!this.interactive || !this.fen || !this.promo.hidden) return;
    const sq = this._sqFromEvent(e); if (!sq) return;
    const p = this.pos[sq];
    if (this.selected && this.legal.some((m) => m.to === sq)) { this._attempt(this.selected, sq); return; }
    if (p && p.color === this.turn && this.opts.legalFrom) {
      this.selected = sq; this.legal = this.opts.legalFrom(sq) || []; this._decorate();
      const el = this.pcL.querySelector(`[data-sq="${sq}"]`);
      if (el) { this.drag = { sq, el, moved: false, x: e.clientX, y: e.clientY }; el.classList.add('dragging'); this._dragTo(e); }
    } else { this.selected = null; this.legal = []; this._decorate(); }
  }
  _dragTo(e) {
    const d = this.drag; if (!d) return; const r = this.el.getBoundingClientRect(); const sz = r.width / 8;
    d.el.style.transform = `translate(${e.clientX - r.left - sz / 2}px, ${e.clientY - r.top - sz / 2}px)`; d.el.style.width = sz + 'px'; d.el.style.height = sz + 'px';
  }
  _move(e) { const d = this.drag; if (!d) return; if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 4) d.moved = true; if (d.moved) this._dragTo(e); }
  _up(e) {
    const d = this.drag; if (!d) return; this.drag = null;
    d.el.classList.remove('dragging'); d.el.style.width = ''; d.el.style.height = ''; this._place(d.el, d.sq);
    if (!d.moved) return; // click: leave selected
    const to = this._sqFromEvent(e);
    if (to && to !== d.sq && this.legal.some((m) => m.to === to)) this._attempt(d.sq, to);
    else { this.selected = null; this.legal = []; this._decorate(); }
  }
  async _attempt(from, to) {
    const piece = this.pos[from]; let promotion;
    if (piece.type === 'p' && (to[1] === '8' || to[1] === '1')) { promotion = await this._askPromotion(piece.color, to); if (!promotion) { this.selected = null; this.legal = []; this._decorate(); this.render(); return; } }
    this.selected = null; this.legal = [];
    this.opts.onMove && this.opts.onMove({ from, to, promotion });
  }
  _askPromotion(color, to) {
    return new Promise((resolve) => {
      const [c] = this._idx(to); const top = (color === 'w') !== this.flipped; const x = Math.min(c, 4) * 12.5;
      this.promo.hidden = false; this.promo.style.left = x + '%'; this.promo.style.top = top ? '0' : '50%';
      this.promo.innerHTML = ['q', 'n', 'r', 'b'].map((t) => `<button data-t="${t}" aria-label="Promote to ${t}">${pieceSVG(color, t)}</button>`).join('') + `<button class="x" data-t="">✕</button>`;
      this.promo.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; this.promo.hidden = true; resolve(b.dataset.t || null); };
    });
  }
  // animate a move before the position is re-set
  animate(from, to) {
    return new Promise((res) => {
      const el = this.pcL.querySelector(`[data-sq="${from}"]`); if (!el) return res();
      const cap = this.pcL.querySelector(`[data-sq="${to}"]`); if (cap) cap.style.opacity = '0';
      el.classList.add('sliding'); this._place(el, to); setTimeout(res, 190);
    });
  }
}
