import { Chess } from './chess.js';
import { Board, pieceSVG } from './board.js';
import { startBrowserEngine } from './engine.js';
import { play, playSan, unlock, isMuted, setMuted } from './sound.js';
import { Guide, bulletList } from './guide.js';
import { moveEffects, explainMove, explainMistake, thinkingChecklist, winPct, fmtScore, cpOf, moveAccuracy, classify, pvText, sanOf, uciToMove, evalWords } from './explain.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const other = (c) => (c === 'w' ? 'b' : 'w');
const SIDE = { w: 'White', b: 'Black' };
const store = { get(k, d) { try { const v = localStorage.getItem('gma.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('gma.' + k, JSON.stringify(v)); } catch {} } };
let toastT; function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2400); }

$('#logo').innerHTML = pieceSVG('b', 'n');
const sndBtn = $('#snd'); const paintSnd = () => (sndBtn.textContent = isMuted() ? '🔇 Muted' : '🔊 Sound'); paintSnd();
sndBtn.onclick = () => { unlock(); setMuted(!isMuted()); paintSnd(); if (!isMuted()) play('move'); };
window.addEventListener('pointerdown', unlock, true); window.addEventListener('keydown', unlock, true);
const KNIGHT_ICO = pieceSVG('b', 'n');
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const kingInCheck = (ch) => { if (!ch.isCheck()) return null; for (const row of ch.board()) for (const p of row) if (p && p.type === 'k' && p.color === ch.turn()) return p.square; return null; };
const legalFromFor = (getChess) => (sq) => getChess().moves({ square: sq, verbose: true }).map((m) => ({ to: m.to }));
const uci = (m) => m.from + m.to + (m.promotion || '');

// ------------------------------------------------------------------ engine
let engine = null, engineReady = null;
const pill = $('#engine-pill');
function setPill(cls, text) { pill.className = 'pill ' + cls; pill.querySelector('span').textContent = text; }
engineReady = startBrowserEngine('/engine/').then((e) => { engine = e; setPill('ok', e.name + ' ready'); if (state.view === 'analyze') analyzeCurrent(); return e; })
  .catch((err) => { setPill('err', 'Engine unavailable'); console.error(err); return null; });
const needEngine = async () => { const e = engine || (await engineReady); if (!e) toast('The chess engine could not start in this browser.'); return e; };

// ------------------------------------------------------------------ theme + nav
const state = { view: 'train' };
$('#theme').value = store.get('theme', 'slate'); document.body.dataset.theme = $('#theme').value;
$('#theme').onchange = (e) => { document.body.dataset.theme = e.target.value; store.set('theme', e.target.value); };
function show(view) {
  state.view = view; guide.reset();
  $$('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
  $$('.view').forEach((v) => v.classList.toggle('on', v.id === 'view-' + view));
  if (location.hash !== '#' + view) history.replaceState(null, '', '#' + view);
  if (view === 'analyze' && engine) analyzeCurrent();
}
$('#nav').onclick = (e) => { const b = e.target.closest('button'); if (b) show(b.dataset.view); };

// ------------------------------------------------------------------ shared UI
function renderCoach(el, ex, { title = 'Best move', lead = '' } = {}) {
  const alts = ex.alts.filter((a) => a.san !== ex.san);
  el.innerHTML = `
    <div class="head"><div class="ico">${KNIGHT_ICO}</div>
      <div style="flex:1"><div class="muted small" style="letter-spacing:1.4px;text-transform:uppercase;font-weight:700">${esc(title)}</div><div class="mv">${esc(ex.san)}</div></div>
      <span class="chip">${esc(ex.scoreText)}</span></div>
    ${lead}
    <div class="hl">${esc(ex.headline)}</div>
    <div class="muted small">${esc(ex.evalText)}.</div>
    <ul>${ex.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
    ${ex.themes.length ? `<div class="chips" style="margin-top:12px">${ex.themes.map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</div>` : ''}
    ${ex.line ? `<div class="line">${esc(ex.line)}</div>` : ''}
    ${alts.length ? `<div class="alts"><div class="muted small" style="letter-spacing:1.2px;text-transform:uppercase;font-weight:700">Other candidates</div>${alts.map((a) => `<div><b>${esc(a.san)}</b><span>${a.missesMate ? 'misses the forced mate' : a.loss < 0.15 ? 'about equal' : 'about ' + a.loss.toFixed(1) + ' pawns worse'} <span class="muted">(${esc(a.scoreText)})</span></span></div>`).join('')}</div>` : ''}`;
  el.hidden = false;
}
function setEvalBar(prefix, score) {
  const w = $(`#${prefix}-eval-w`); if (!w) return;
  const pct = score ? winPct(score) : 50;
  w.style.height = Math.max(3, Math.min(97, pct)) + '%';
  const txt = score ? fmtScore(score).replace('+', '') : '';
  const white = !score || winPct(score) >= 50;
  $(`#${prefix}-eval-t`).textContent = white ? txt : ''; $(`#${prefix}-eval-b`).textContent = white ? '' : txt;
}
function scoreClass(s) { return cpOf(s) < 0 ? 'neg' : ''; }
function linesHTML(fen, lines) {
  return lines.map((l, i) => `<div class="eline" data-i="${i}"><span class="sc ${scoreClass(l.score)}">${esc(fmtScore(l.score))}</span><span class="pv">${esc(pvText(fen, l.pv, 9))}</span></div>`).join('');
}
const playerbar = (el, color, name, extra = '') => { el.innerHTML = `<span class="dot ${color}"></span><b>${esc(name)}</b><span>${extra}</span>`; };


// ------------------------------------------------------------------ move verdicts (shared by Analyze and Play)
const numOf = (fen) => { const t = fen.split(' '); const n = +t[5] || 1; return t[1] === 'w' ? n + '.' : n + '…'; };
const GOODSET = ['best', 'excellent', 'good'];
function verdictHTML({ fen, uciPlayed, best, played, others = [] }) {
  const mover = fen.split(' ')[1], sg = mover === 'w' ? 1 : -1;
  const pm = (s) => (sg === 1 ? winPct(s) : 100 - winPct(s));
  const isBest = best.pv[0] === uciPlayed;
  const c = classify(pm(best.score), pm(played.score), isBest);
  const san = sanOf(fen, uciPlayed), bestSan = sanOf(fen, best.pv[0]);
  const lead = { best: 'Best move!', excellent: 'Excellent move', good: 'A good move', inaccuracy: 'An inaccuracy', mistake: 'A mistake', blunder: 'A blunder' }[c.id];
  const good = GOODSET.includes(c.id);
  let why = []; let cont = '';
  try {
    if (good) why = explainMove(fen, played, []).reasons.slice(0, 3);
    else why = explainMistake(fen, played, best).reasons.slice(0, 1);
  } catch (e) { console.error(e); }
  if (!why.length) why = [good ? 'It keeps the position healthy and gives the opponent nothing to aim at.' : 'It gives the opponent a clear advantage compared with the best move.'];
  if (played.pv.length > 1) cont = pvText(fen, played.pv, 6);
  let bestBox = '';
  if (!isBest) {
    let bx = null; try { bx = explainMove(fen, best, others); } catch (e) { console.error(e); }
    const worth = !good || (cpOf(best.score) - cpOf(played.score)) * sg / 100 >= 0.1;
    if (worth && bx) bestBox = `<div class="bestmove"><div class="muted small" style="letter-spacing:1.2px;text-transform:uppercase;font-weight:700">${good ? 'The engine slightly preferred' : 'Better was'}</div><div><b class="sn">${esc(bestSan)}</b> <span class="muted small">${esc(fmtScore(best.score))} · ${esc(bx.headline)}</span></div><ul style="margin-top:8px">${bx.reasons.slice(0, 3).map((r) => `<li>${esc(r)}</li>`).join('')}</ul><div class="line" style="margin-top:10px">${esc(pvText(fen, best.pv, 7))}</div></div>`;
  }
  const opts = others.filter((l) => l.pv[0] !== best.pv[0] && l.pv[0] !== uciPlayed).slice(0, 2).map((l) => {
    const loss = sg * (cpOf(best.score) - cpOf(l.score)) / 100; const mt = best.score.mate !== undefined && (best.score.mate * sg) > 0 && !(l.score.mate !== undefined && (l.score.mate * sg) > 0);
    return `<div><b>${esc(sanOf(fen, l.pv[0]))}</b><span>${mt ? 'misses the forced mate' : loss < 0.15 ? 'also about equal' : 'about ' + Math.min(10, loss).toFixed(1) + ' pawns worse'} <span class="muted">(${esc(fmtScore(l.score))})</span></span></div>`;
  }).join('');
  const sw = `${esc(fmtScore(best.score))} → ${esc(fmtScore(played.score))}`;
  return `<div class="vhead"><span class="badge b-${c.id}">${esc(c.sym)}</span><div style="flex:1"><div class="vt">${esc(numOf(fen))} ${esc(san)} <span class="vl b-${c.id}">${esc(lead)}</span></div><div class="muted small">Evaluation: best was ${esc(fmtScore(best.score))}, after your move ${esc(fmtScore(played.score))}</div></div></div>
  <h4>${good ? 'Why it works' : 'What goes wrong'}</h4><ul>${why.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>${cont ? `<div class="line" style="margin-top:10px">${esc(cont)}</div>` : ''}
  ${bestBox}${opts ? `<h4>Other options</h4><div class="opts">${opts}</div>` : ''}`;
}
function playFeedbackSound(id) { setTimeout(() => play(GOODSET.includes(id) ? (id === 'best' ? 'good' : 'good') : 'warn'), 230); }


// ------------------------------------------------------------------ floating move guide
const guide = new Guide({ onShowBest: ({ from, to }) => { const b = state.view === 'analyze' ? A.board : state.view === 'play' ? P.board : T.board; b.setArrows([{ from, to, cls: 'best' }]); } });
function simpleVerdict(id, text) {
  const c = { best: ['★', 'Correct'], good: ['✓', 'Fine'], mistake: ['?', 'Not the best'] }[id] || ['•', ''];
  return `<div class="vrow"><span class="badge sm b-${id}">${c[0]}</span><b class="vl b-${id}">${c[1]}</b></div><div class="small">${esc(text)}</div>`;
}
function verdictCompact({ fen, uciPlayed, best, played, others = [], cpu = false, elo = 0 }) {
  const mover = fen.split(' ')[1], sg = mover === 'w' ? 1 : -1; const pm = (s) => (sg === 1 ? winPct(s) : 100 - winPct(s));
  const isBest = best.pv[0] === uciPlayed; const c = classify(pm(best.score), pm(played.score), isBest); const good = GOODSET.includes(c.id);
  const lead = { best: 'Best move', excellent: 'Excellent', good: 'Good move', inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' }[c.id];
  let reason = ''; try { reason = good ? explainMove(fen, played, []).reasons[0] : explainMistake(fen, played, best).reasons[0]; } catch (e) { console.error(e); }
  const worth = !isBest && (!good || (cpOf(best.score) - cpOf(played.score)) * sg / 100 >= 0.1);
  let bestBox = '';
  if (worth) {
    let bx = null, fx = []; try { bx = explainMove(fen, best, others); fx = moveEffects(fen, best.pv[0]).bullets.filter((b) => b.kind !== 'main').slice(0, 2); } catch (e) { console.error(e); }
    bestBox = `<div class="mw-bestline"><div><b>${good ? 'Slightly better' : 'Best here'}: ${esc(sanOf(fen, best.pv[0]))}</b> <span class="muted small">${esc(fmtScore(best.score))}</span></div>${bx ? `<div class="small">${esc(bx.reasons[0] || '')}</div>` : ''}${fx.length ? bulletList(fx) : ''}</div>`;
  }
  const cpuNote = cpu && !isBest ? `<div class="small muted" style="margin-top:8px">Stockfish is set to about ${elo} strength, so it doesn't always choose the strongest move.</div>` : '';
  return `<div class="vrow"><span class="badge sm b-${c.id}">${esc(c.sym)}</span><div><b class="vl b-${c.id}">${esc(lead)}</b> <span class="muted small">${esc(fmtScore(best.score))} → ${esc(fmtScore(played.score))}</span></div></div>
  <div class="small">${esc(reason)}</div>${bestBox}${cpuNote}`;
}
const judgeCache = new Map();
function judge(fen, u, { pre = null, eng = null } = {}) {
  const key = fen + '|' + u; if (judgeCache.has(key)) return judgeCache.get(key);
  const p = (async () => {
    const e = eng || engine || (await engineReady); if (!e) return null;
    let lines = pre && pre.length && (pre[0].depth || 0) >= 10 ? pre : null;
    if (!lines) lines = (await e.analyze({ fen, depth: 14, multipv: 3 })).lines;
    if (!lines.length) return null;
    let played = lines.find((l) => l.pv[0] === u && (l.depth || 0) >= 10);
    if (!played) played = (await e.analyze({ fen, depth: 14, searchmoves: [u] })).lines[0];
    if (!played) return null;
    return { best: lines[0], played, others: lines.filter((l) => l !== lines[0] && l.pv[0] !== u) };
  })();
  judgeCache.set(key, p); if (judgeCache.size > 200) judgeCache.delete(judgeCache.keys().next().value); return p;
}

// ================================================================== TRAIN
const T = { puzzles: [], pool: [], diff: 'any', theme: null, cur: null, chess: null, board: null, busy: false, userMoves: 0, failed: false, hinted: 0, done: false, rating: store.get('rating', 1200), streak: store.get('streak', 0), solved: store.get('solved', []), tried: store.get('tried', 0), correct: store.get('correct', 0) };
T.board = new Board($('#t-board'), { legalFrom: legalFromFor(() => T.chess), onMove: (m) => trainMove(m) });
const puzzleRating = (p) => Math.round(800 + Math.min(12, p.solveDepth || 4) * 95 + (p.mateIn ? p.mateIn * 60 : 0) + (p.kind === 'classic' ? 0 : 0));
const diffOf = (p) => (p.level ? p.level : p.mateIn === 1 || p.solveDepth <= 3 ? 'easy' : p.solveDepth >= 8 || p.mateIn >= 3 ? 'hard' : 'medium');
function updStats() {
  $('#s-rating').textContent = T.rating; $('#s-streak').textContent = T.streak; $('#s-solved').textContent = T.solved.length; $('#s-acc').textContent = T.tried ? Math.round((T.correct / T.tried) * 100) + '%' : '–';
  store.set('rating', T.rating); store.set('streak', T.streak); store.set('solved', T.solved); store.set('tried', T.tried); store.set('correct', T.correct);
}
function banner(el, cls, turn, h, p) { el.className = 'banner ' + (cls || ''); el.innerHTML = `<span class="turn ${turn}"></span><div><h2>${esc(h)}</h2><p>${esc(p || '')}</p></div>`; }
async function loadPuzzles() {
  try {
    const r = await fetch('/puzzles.json'); T.puzzles = await r.json();
  } catch (e) { banner($('#t-banner'), 'bad', 'w', 'Could not load puzzles', 'Reload the page to try again.'); return; }
  const themes = {}; T.puzzles.forEach((p) => (p.themes || []).forEach((t) => (themes[t] = (themes[t] || 0) + 1)));
  const top = Object.entries(themes).filter(([t, n]) => n >= 3 && !['Positional', 'Caution', 'Defence', 'Check'].includes(t)).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([t]) => t);
  $('#t-themes').innerHTML = top.map((t) => `<span class="chip btnish" data-t="${esc(t)}">${esc(t)}</span>`).join('');
  buildPool(); nextPuzzle();
}
function buildPool() {
  T.pool = T.puzzles.filter((p) => (T.diff === 'any' || diffOf(p) === T.diff) && (!T.theme || (p.themes || []).includes(T.theme)));
  if (!T.pool.length) T.pool = T.puzzles;
}
$('#t-diff').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; T.diff = b.dataset.d; $$('#t-diff button').forEach((x) => x.classList.toggle('on', x === b)); buildPool(); nextPuzzle(); };
$('#t-themes').onclick = (e) => { const c = e.target.closest('.chip'); if (!c) return; T.theme = T.theme === c.dataset.t ? null : c.dataset.t; $$('#t-themes .chip').forEach((x) => x.classList.toggle('on', x.dataset.t === T.theme)); buildPool(); nextPuzzle(); };
function nextPuzzle() {
  if (!T.pool.length) return;
  const fresh = T.pool.filter((p) => !T.solved.includes(p.id) && p.id !== T.cur?.id);
  const src = fresh.length ? fresh : T.pool.filter((p) => p.id !== T.cur?.id);
  // prefer puzzles near the player's rating
  const sorted = [...src].sort((a, b) => Math.abs(puzzleRating(a) - T.rating) - Math.abs(puzzleRating(b) - T.rating)).slice(0, Math.max(4, Math.ceil(src.length / 3)));
  loadPuzzle(sorted[Math.floor(Math.random() * sorted.length)]);
}
function loadPuzzle(p) {
  T.cur = p; T.chess = new Chess(p.fen); T.userMoves = 0; T.failed = false; T.hinted = 0; T.done = false; T.busy = false; T.onPv = true; T.step = 0;
  T.maxSteps = p.mateIn ? p.mateIn : Math.min(2, Math.ceil(p.pv.length / 2));
  guide.reset(); guide.setBestMessage('Hidden while you solve the puzzle so it doesn’t spoil it. Use the Hint button, or solve it to unlock this tab.');
  T.board.setFlipped(p.side === 'b'); T.board.set(p.fen); T.board.setArrows([]); T.board.setMarks({}); T.board.setInteractive(true);
  banner($('#t-banner'), '', p.side, `${SIDE[p.side]} to move`, p.kind === 'classic' ? `${p.name} — find the best move.` : `Find the best move${p.mateIn ? ` — mate in ${p.mateIn}` : ''}.`);
  playerbar($('#t-top'), other(p.side), SIDE[other(p.side)], 'Opponent'); playerbar($('#t-bot'), p.side, 'You', `Puzzle rating ≈ ${puzzleRating(p)}`);
  $('#t-hintbox').hidden = true; $('#t-coach').hidden = true; $('#t-next').hidden = true; $('#t-hint').disabled = false; $('#t-solution').disabled = false; $('#t-skip').hidden = false;
  updStats();
}
async function trainMove(m) {
  if (T.busy || T.done) return; T.busy = true;
  const fen = T.chess.fen(); const u = uci(m);
  let mv; try { mv = T.chess.move(m); } catch { T.busy = false; T.board.set(fen); return; }
  const after = T.chess.fen(); playSan(mv.san); T.lastKey = guide.setLast({ fen, uci: u, who: 'You' });
  T.board.setArrows([]); T.board.setMarks({});
  await T.board.animate(m.from, m.to); T.board.set(after, { last: { from: m.from, to: m.to }, check: kingInCheck(T.chess) });
  // judge
  let ok = false, info = null;
  const expected = T.onPv ? T.cur.pv[T.step * 2] : null;
  if (T.chess.isCheckmate()) ok = true;
  else if (expected && u === expected) ok = true;
  else {
    const e = await needEngine();
    if (e) {
      banner($('#t-banner'), '', T.cur.side, 'Checking…', 'Comparing your move with the engine.');
      const before = new Chess(fen);
      const bestLine = T.onPv && T.cur.pv[T.step * 2] && T.step === 0 ? { score: T.cur.score, pv: T.cur.pv } : (await e.analyze({ fen, depth: 12, multipv: 1 })).lines[0];
      const playedLine = (await e.analyze({ fen, depth: 12, searchmoves: [u] })).lines[0];
      const sg = T.cur.side === 'w' ? 1 : -1;
      const wb = sg === 1 ? winPct(bestLine.score) : 100 - winPct(bestLine.score), wp = sg === 1 ? winPct(playedLine.score) : 100 - winPct(playedLine.score);
      ok = wb - wp <= 6 || (T.onPv === false && wp >= 90); info = { bestLine, playedLine, fen };
      if (ok) T.onPv = false;
    }
  }
  if (ok) { guide.setVerdict(T.lastKey, simpleVerdict('best', T.chess.isCheckmate() ? 'Checkmate — exactly the move this puzzle was looking for.' : 'This is the move that keeps the advantage — it matches the best line.')); T.userMoves++; T.step++; await onPuzzleStep(); }
  else await onPuzzleFail(fen, u, info);
  T.busy = false;
}
async function onPuzzleStep() {
  if (T.chess.isGameOver() || T.userMoves >= T.maxSteps) return puzzleSolved();
  banner($('#t-banner'), 'good', T.cur.side, 'Correct!', 'Keep going — the opponent replies.');
  // opponent reply
  let reply = T.onPv ? T.cur.pv[(T.step - 1) * 2 + 1] : null;
  if (!reply) { const e = await needEngine(); if (e) reply = (await e.analyze({ fen: T.chess.fen(), depth: 10 })).bestmove; }
  if (!reply) return puzzleSolved();
  await sleep(450);
  const m = uciToMove(reply); const before = T.chess.fen(); let r; try { r = T.chess.move(m); } catch { return puzzleSolved(); }
  playSan(r.san); guide.setLast({ fen: before, uci: reply, who: 'Opponent', verdict: simpleVerdict('good', 'The opponent’s forced reply in this puzzle. Now look for your follow-up.') });
  await T.board.animate(m.from, m.to); T.board.set(T.chess.fen(), { last: { from: m.from, to: m.to }, check: kingInCheck(T.chess) });
  banner($('#t-banner'), '', T.cur.side, `Your move`, `${r.san} was played. Find the next best move.`);
}
async function onPuzzleFail(fenBefore, u, info) {
  if (!T.failed) { T.failed = true; T.tried++; T.streak = 0; T.rating = Math.max(400, T.rating - Math.round(24 * (1 - 1 / (1 + 10 ** ((puzzleRating(T.cur) - T.rating) / 400))))); updStats(); }
  let why = 'That is not the best move here.';
  if (info) { try { why = explainMistake(fenBefore, info.playedLine, info.bestLine).reasons[0]; } catch {} }
  const bad = u.slice(2, 4); T.board.setMarks({ [bad]: 'mk-bad' }); play('wrong'); guide.setVerdict(T.lastKey, simpleVerdict('mistake', why));
  banner($('#t-banner'), 'bad', T.cur.side, 'Not quite', why);
  await sleep(1600);
  T.chess.undo(); T.board.setMarks({}); T.board.set(fenBefore, T.lastShown || {}); T.board.set(fenBefore);
  banner($('#t-banner'), '', T.cur.side, `${SIDE[T.cur.side]} to move`, 'Try again, or use the hint.');
}
function puzzleSolved() {
  T.done = true; T.board.setInteractive(false); setTimeout(() => play('correct'), 180);
  const assisted = T.failed || T.hinted > 0;
  if (!T.failed) { T.tried++; if (!T.hinted) { T.correct++; T.streak++; T.rating += Math.round(24 * (1 - 1 / (1 + 10 ** ((T.rating - puzzleRating(T.cur)) / 400)))) ; } else T.streak = 0; }
  if (!T.solved.includes(T.cur.id)) T.solved.push(T.cur.id);
  updStats();
  banner($('#t-banner'), 'good', T.cur.side, assisted ? 'Solved — with some help' : 'Excellent! Puzzle solved', T.streak > 1 && !assisted ? `${T.streak} in a row 🔥` : 'Read the explanation below to lock in the idea.');
  showExplanation(); $('#t-next').hidden = false; $('#t-skip').hidden = true; $('#t-hint').disabled = true; $('#t-solution').disabled = true;
}
function showExplanation() {
  const p = T.cur; const ex = explainMove(p.fen, { score: p.score, pv: p.pv }, []); guide.setBest({ fen: p.fen, lines: [{ score: p.score, pv: p.pv }] });
  const lead = p.lesson ? `<div class="fb best" style="margin:8px 0 10px">${esc(p.lesson)}</div>` : '';
  renderCoach($('#t-coach'), ex, { title: 'Why this works', lead });
  const c = $('#t-coach'); c.insertAdjacentHTML('beforeend', `<div class="row" style="margin-top:12px"><button class="btn sm" id="t-replay">▶ Replay the line</button></div>`);
  $('#t-replay').onclick = () => replayLine(p);
}
async function replayLine(p) {
  const ch = new Chess(p.fen); T.board.setFlipped(p.side === 'b'); T.board.set(p.fen); T.board.setArrows([]);
  for (const u of p.pv.slice(0, 7)) { await sleep(750); const m = uciToMove(u); let r; try { r = ch.move(m); } catch { break; } await T.board.animate(m.from, m.to); T.board.set(ch.fen(), { last: { from: m.from, to: m.to }, check: kingInCheck(ch) }); }
}
$('#t-hint').onclick = () => {
  if (T.done) return; T.hinted++; play('hint'); const p = T.cur;
  const best = p.pv[T.onPv ? T.step * 2 : 0] || p.best; const cur = T.chess.fen();
  const box = $('#t-hintbox');
  if (T.hinted === 1) {
    const ck = thinkingChecklist(cur); box.hidden = false;
    $('#t-checklist').innerHTML = [...ck.lines.map((l) => l), 'Ask: which of my pieces is badly placed — and which enemy piece is undefended?'].map((l, i) => `<li><span class="n">${i + 1}</span><span>${esc(l)}</span></li>`).join('');
    toast('Hint 1: start with threats, checks and captures. Press Hint again for more.');
  } else if (T.hinted === 2 && T.onPv) { T.board.setMarks({ [best.slice(0, 2)]: 'mk-hint' }); toast('Hint 2: this piece moves. Press Hint again to see where.'); }
  else { T.board.setArrows([{ from: best.slice(0, 2), to: best.slice(2, 4), cls: 'hint' }]); toast('Hint 3: here is the move.'); }
};
$('#t-solution').onclick = () => {
  if (T.done) return; if (!T.failed) { T.failed = true; T.tried++; T.streak = 0; } T.hinted = 3; updStats();
  const best = T.cur.pv[T.onPv ? T.step * 2 : 0] || T.cur.best; T.board.setArrows([{ from: best.slice(0, 2), to: best.slice(2, 4), cls: 'best' }]);
  T.done = true; T.board.setInteractive(false); banner($('#t-banner'), '', T.cur.side, 'Solution revealed', 'Study the explanation, then try the next one.'); showExplanation(); $('#t-next').hidden = false; $('#t-skip').hidden = true;
};
$('#t-skip').onclick = () => { if (!T.failed) { T.tried++; T.streak = 0; T.failed = true; updStats(); } nextPuzzle(); };
$('#t-next').onclick = () => { T.board.setInteractive(true); nextPuzzle(); };

// ================================================================== ANALYZE
const OPERA = '[Event "Paris"]\n[Site "Paris FRA"]\n[Date "1858.??.??"]\n[White "Paul Morphy"]\n[Black "Duke Karl / Count Isouard"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0';
const A = { start: START, moves: [], cur: 0, headers: {}, cache: new Map(), review: null, arrows: true, flipped: false, token: 0 };
A.board = new Board($('#a-board'), { legalFrom: legalFromFor(() => new Chess(fenAt(A.cur))), onMove: (m) => analyzeUserMove(m) });
function fenAt(i) { return i === 0 ? A.start : A.moves[i - 1].fen; }
function buildGame(startFen, sanOrMoves) {
  A.start = startFen; A.moves = []; const ch = new Chess(startFen);
  for (const m of sanOrMoves) { const r = ch.move(m); A.moves.push({ san: r.san, uci: r.from + r.to + (r.promotion || ''), from: r.from, to: r.to, fen: ch.fen() }); }
}
function loadText(text) {
  text = text.trim(); if (!text) return toast('Paste a PGN or FEN first.');
  try {
    if (/^[rnbqkpRNBQKP1-8]+(\/[rnbqkpRNBQKP1-8]+){7}\s+[wb]/.test(text)) { new Chess(text); A.headers = {}; buildGame(text, []); }
    else {
      const ch = new Chess(); ch.loadPgn(text); A.headers = ch.header();
      const hist = ch.history({ verbose: true }); const sf = A.headers.FEN && A.headers.SetUp === '1' ? A.headers.FEN : START;
      buildGame(sf, hist.map((h) => h.san));
    }
  } catch (e) { return toast('Could not read that game: ' + String(e.message || e).slice(0, 80)); }
  A.cache.clear(); A.review = null; A.cur = 0; $('#a-report').innerHTML = ''; goPly(A.moves.length ? 0 : 0);
  toast(A.moves.length ? `Loaded ${A.moves.length} moves.` : 'Position loaded.');
}
$('#a-load').onclick = () => loadText($('#a-input').value);
$('#a-example').onclick = () => { $('#a-input').value = OPERA; loadText(OPERA); };
$('#a-reset').onclick = () => { A.headers = {}; buildGame(START, []); A.cache.clear(); A.review = null; $('#a-report').innerHTML = ''; goPly(0); };
$('#a-flip').onclick = () => { A.flipped = !A.flipped; A.board.setFlipped(A.flipped); updBars(); };
$('#a-arrows').onclick = (e) => { A.arrows = !A.arrows; e.target.textContent = 'Arrows: ' + (A.arrows ? 'on' : 'off'); drawArrows(); };
$('#a-first').onclick = () => goPly(0); $('#a-prev').onclick = () => goPly(A.cur - 1); $('#a-next').onclick = () => goPly(A.cur + 1); $('#a-last').onclick = () => goPly(A.moves.length);
$('#a-copy').onclick = async () => { const ch = new Chess(A.start); A.moves.forEach((m) => ch.move(m.san)); Object.entries(A.headers).forEach(([k, v]) => v && ch.setHeader(k, v)); try { await navigator.clipboard.writeText(ch.pgn()); toast('PGN copied'); } catch { $('#a-input').value = ch.pgn(); toast('Clipboard blocked — PGN placed in the box above.'); } };
document.addEventListener('keydown', (e) => {
  if (state.view !== 'analyze' || /TEXTAREA|INPUT|SELECT/.test(e.target.tagName)) return;
  if (e.key === 'ArrowLeft') { goPly(A.cur - 1); e.preventDefault(); } else if (e.key === 'ArrowRight') { goPly(A.cur + 1); e.preventDefault(); } else if (e.key === 'Home') goPly(0); else if (e.key === 'End') goPly(A.moves.length);
});
function updBars() {
  const white = A.headers.White || 'White', black = A.headers.Black || 'Black';
  const top = A.flipped ? 'w' : 'b';
  playerbar($('#a-top'), top, top === 'w' ? white : black, top === 'w' ? A.headers.WhiteElo || '' : A.headers.BlackElo || '');
  playerbar($('#a-bot'), other(top), other(top) === 'w' ? white : black, other(top) === 'w' ? A.headers.WhiteElo || '' : A.headers.BlackElo || '');
}
function goPly(i, { silent = false } = {}) {
  const prevPly = A.cur; i = Math.max(0, Math.min(A.moves.length, i)); A.cur = i; A.vFor = null;
  if (!silent && Math.abs(i - prevPly) === 1) playSan(A.moves[Math.max(i, prevPly) - 1].san);
  const fen = fenAt(i); const ch = new Chess(fen); const mv = i ? A.moves[i - 1] : null;
  A.board.set(fen, { last: mv ? { from: mv.from, to: mv.to } : null, check: kingInCheck(ch) });
  if (i > 0) { const mvv = A.moves[i - 1]; const sd = fenAt(i - 1).split(' ')[1]; guide.setLast({ fen: fenAt(i - 1), uci: mvv.uci, who: sd === 'w' ? (A.headers.White || '') : (A.headers.Black || ''), focus: false }); } else guide.setLast(null);
  updBars(); renderMoves(); analyzeCurrent(); drawGraph();
}
function renderMoves() {
  const el = $('#a-moves'); let h = '';
  const startTurn = A.start.split(' ')[1]; let num = +A.start.split(' ')[5] || 1;
  let idx = 0; if (startTurn === 'b' && A.moves.length) { h += `<span class="n">${num}.</span><span class="m"> … </span>`; }
  const cell = (m, i) => { const c = A.review?.cls?.[i]; return `<span class="m ${c ? 'cls-' + c.id : ''} ${A.cur === i + 1 ? 'cur' : ''}" data-i="${i + 1}">${esc(m.san)}${c && ['inaccuracy', 'mistake', 'blunder'].includes(c.id) ? `<small>${esc(c.sym)}</small>` : ''}</span>`; };
  for (let i = 0; i < A.moves.length; i++) {
    const white = (startTurn === 'w') === (i % 2 === 0);
    if (white) h += `<span class="n">${num}.</span>`;
    h += cell(A.moves[i], i);
    if (!white) num++;
    else if (i === A.moves.length - 1) h += '<span></span>';
  }
  el.innerHTML = h || '<span class="muted small" style="grid-column:1/-1">No moves yet — play some, or load a game.</span>';
  const cur = el.querySelector('.cur');
  if (cur) { const er = el.getBoundingClientRect(), cr = cur.getBoundingClientRect(); if (cr.top < er.top) el.scrollTop -= er.top - cr.top + 6; else if (cr.bottom > er.bottom) el.scrollTop += cr.bottom - er.bottom + 6; } // scroll only the list, never the page
}
$('#a-moves').onclick = (e) => { const m = e.target.closest('.m[data-i]'); if (m) goPly(+m.dataset.i); };
async function analyzeUserMove(m) {
  const fen = fenAt(A.cur); const ch = new Chess(fen); let r; try { r = ch.move(m); } catch { A.board.set(fen); return; }
  const same = A.moves[A.cur] && A.moves[A.cur].uci === uci(m);
  if (!same) { A.moves = A.moves.slice(0, A.cur); A.moves.push({ san: r.san, uci: uci(m), from: r.from, to: r.to, fen: ch.fen() }); A.review = null; $('#a-report').innerHTML = ''; }
  await A.board.animate(m.from, m.to); goPly(A.cur + 1);
}
let lineRaf = 0;
const EMPTY_VERDICT = '<div class="empty">Step through the moves with ← → (or play a move on the board) and I will tell you whether each move was good or bad, and why.</div>';
async function ensure(fen, depth, mpv) {
  const need = Math.min(mpv, new Chess(fen).moves().length); const c = A.cache.get(fen);
  if (c && c.depth >= depth && c.lines.length >= need) return c.lines;
  const e = engine; if (!e) return null;
  const r = await e.analyze({ fen, depth, multipv: mpv });
  if (r.lines.length && (!c || r.lines[0].depth >= c.depth)) A.cache.set(fen, { lines: r.lines, depth: r.lines[0].depth });
  return r.lines;
}
function renderVerdict(curLines) {
  if (A.cur === 0 || !A.prev || A.prev.for !== A.cur || !A.prev.lines?.length) return;
  const played = A.moves[A.cur - 1], fenPrev = fenAt(A.cur - 1), fenNow = fenAt(A.cur), chNow = new Chess(fenNow); let pl;
  if (chNow.isCheckmate()) pl = { score: { mate: chNow.turn() === 'w' ? -1 : 1 }, pv: [played.uci] };
  else if (chNow.isGameOver()) pl = { score: { cp: 0 }, pv: [played.uci] };
  else if (curLines && curLines.length) pl = { score: curLines[0].score, pv: [played.uci, ...curLines[0].pv] };
  else return;
  const best = A.prev.lines[0]; const others = A.prev.lines.filter((l) => l !== best && l.pv[0] !== played.uci);
  $('#a-verdict').innerHTML = verdictHTML({ fen: fenPrev, uciPlayed: played.uci, best, played: pl, others });
  guide.setVerdict(fenPrev + '|' + played.uci, verdictCompact({ fen: fenPrev, uciPlayed: played.uci, best, played: pl, others }));
}
async function analyzeCurrent() {
  if (state.view !== 'analyze') return;
  const fen = fenAt(A.cur); const ch = new Chess(fen); const token = ++A.token;
  A.board.setArrows([]); A.prev = null; A.vFor = null;
  const e = engine; const hasPrev = A.cur > 0;
  if (!hasPrev) $('#a-verdict').innerHTML = EMPTY_VERDICT;
  if (!e) { $('#a-lines').innerHTML = '<div class="empty">Waiting for the engine…</div>'; if (hasPrev) $('#a-verdict').innerHTML = '<div class="empty">Waiting for the engine…</div>'; return; }
  if (hasPrev) {
    const pc = A.cache.get(fenAt(A.cur - 1));
    if (!(pc && pc.depth >= 14)) $('#a-verdict').innerHTML = '<div class="empty">Judging your move…</div>';
    const prevLines = await ensure(fenAt(A.cur - 1), 14, 3);
    if (token !== A.token) return;
    A.prev = { for: A.cur, lines: prevLines || [] };
  }
  if (ch.isGameOver()) {
    const res = ch.isCheckmate() ? `Checkmate — ${SIDE[other(ch.turn())]} wins.` : 'Draw.';
    $('#a-lines').innerHTML = `<div class="empty">${res}</div>`; $('#a-coach').innerHTML = `<div class="empty">${res}</div>`; $('#a-depth').textContent = ''; setEvalBar('a', ch.isCheckmate() ? { mate: ch.turn() === 'w' ? -1 : 1 } : { cp: 0 });
    renderVerdict(null); return;
  }
  const cached = A.cache.get(fen);
  if (cached) { paintAnalysis(fen, cached.lines, cached.depth, true); if (cached.depth >= 18) return; }
  const res = await e.analyze({ fen, depth: 20, multipv: 3, onInfo: (lines, depth) => { if (token !== A.token) return; if (lineRaf) return; lineRaf = requestAnimationFrame(() => { lineRaf = 0; if (token === A.token) paintAnalysis(fen, lines.slice(), depth, false); }); } });
  if (token !== A.token) return;
  if (res.lines.length) { A.cache.set(fen, { lines: res.lines, depth: res.lines[0].depth }); paintAnalysis(fen, res.lines, res.lines[0].depth, true); }
}
function paintAnalysis(fen, lines, depth, final) {
  if (!lines.length || fen !== fenAt(A.cur)) return;
  $('#a-lines').innerHTML = linesHTML(fen, lines); $('#a-depth').textContent = 'depth ' + depth; setEvalBar('a', lines[0].score);
  A.lastLines = lines; A.lastFen = fen; drawArrows();
  if (depth >= 12) { const key = A.cur + (final ? 'f' : 'p'); if (A.vFor !== key && (final || A.vFor === null)) { A.vFor = key; renderVerdict(lines); } }
  if (final || depth >= 14) {
    try {
      guide.setBest({ fen, lines });
      const ex = explainMove(fen, lines[0], lines.slice(1));
      renderCoach($('#a-coach'), ex, { title: ch0(fen) + ' — best move for ' + (fen.split(' ')[1] === 'w' ? 'White' : 'Black') });
    } catch (err) { console.error(err); }
  }
}
const ch0 = (fen) => (new Chess(fen).isGameOver() ? 'Final position' : 'Now');
function drawArrows() {
  if (!A.arrows || !A.lastLines || A.lastFen !== fenAt(A.cur)) return A.board.setArrows([]);
  const arr = A.lastLines.slice(0, 3).map((l, i) => ({ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), cls: i === 0 ? 'best' : 'alt' }));
  A.board.setArrows(arr.reverse());
}

// ---- full game review
$('#a-review').onclick = async () => {
  const e = await needEngine(); if (!e) return; if (!A.moves.length) return toast('Load a game first.');
  const btn = $('#a-review'); btn.disabled = true; const prog = $('#a-prog'); prog.hidden = false; const bar = prog.firstElementChild;
  const n = A.moves.length; const evals = []; const token = ++A.token;
  for (let i = 0; i <= n; i++) {
    const fen = fenAt(i); const ch = new Chess(fen);
    if (ch.isCheckmate()) evals.push({ score: { mate: ch.turn() === 'w' ? -1 : 1 }, pv: [], terminal: true });
    else if (ch.isGameOver()) evals.push({ score: { cp: 0 }, pv: [], terminal: true });
    else { const c = A.cache.get(fen); if (c && c.depth >= 12) evals.push({ score: c.lines[0].score, pv: c.lines[0].pv, lines: c.lines }); else { const r = await e.analyze({ fen, depth: 13, multipv: 2 }); evals.push({ score: r.lines[0].score, pv: r.lines[0].pv, lines: r.lines }); } }
    bar.style.width = ((i + 1) / (n + 1)) * 100 + '%';
  }
  const cls = [], acc = { w: [], b: [] }, tally = { w: {}, b: {} };
  for (let i = 0; i < n; i++) {
    const mover = fenAt(i).split(' ')[1]; const sg = mover === 'w' ? 1 : -1;
    const wb = sg === 1 ? winPct(evals[i].score) : 100 - winPct(evals[i].score), wa = sg === 1 ? winPct(evals[i + 1].score) : 100 - winPct(evals[i + 1].score);
    const isBest = evals[i].pv[0] === A.moves[i].uci; const c = classify(wb, wa, isBest); cls.push({ ...c, drop: wb - wa }); acc[mover].push(moveAccuracy(wb, wa)); tally[mover][c.id] = (tally[mover][c.id] || 0) + 1;
  }
  A.review = { evals, cls, acc, tally }; prog.hidden = true; btn.disabled = false; btn.textContent = '⚡ Re-run review'; renderReport(); renderMoves(); drawGraph(); A.cache.set(fenAt(A.cur), A.cache.get(fenAt(A.cur)) || undefined); analyzeCurrent();
};
function renderReport() {
  const r = A.review; if (!r) return; const avg = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : '–');
  const tl = (t) => ['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'].filter((k) => t[k]).map((k) => `<span class="cls-${k}">${t[k]} ${k}</span>`).join('');
  const moments = r.cls.map((c, i) => ({ i, c })).filter((x) => ['inaccuracy', 'mistake', 'blunder'].includes(x.c.id) && x.c.drop >= 10).sort((a, b) => b.c.drop - a.c.drop).slice(0, 5);
  const num = (i) => { const t = fenAt(i).split(' '); const n = +t[5] || 1; return t[1] === 'w' ? n + '.' : n + '...'; };
  $('#a-report').innerHTML = `<div class="acc"><div><div class="who">${esc(A.headers.White || 'White')}</div><div class="big">${avg(r.acc.w)}%</div><div class="tally">${tl(r.tally.w)}</div></div><div><div class="who">${esc(A.headers.Black || 'Black')}</div><div class="big">${avg(r.acc.b)}%</div><div class="tally">${tl(r.tally.b)}</div></div></div>
  <svg class="graph" id="a-graph" viewBox="0 0 400 96" preserveAspectRatio="none" style="margin-top:12px"></svg>
  <h3 style="margin:16px 0 8px">Key moments</h3><div class="lines">${moments.length ? moments.map((m) => `<div class="moment" data-i="${m.i}"><div><div class="t cls-${m.c.id}"><small>${esc(m.c.sym)}</small> ${num(m.i)} ${esc(A.moves[m.i].san)}</div><div class="sub">${esc(m.c.label)} — click to see what was better</div></div></div>`).join('') : '<div class="empty">No big mistakes found. Clean game!</div>'}</div>`;
  $('#a-report').onclick = (e) => { const m = e.target.closest('.moment'); if (m) goPly(+m.dataset.i); const g = e.target.closest('#a-graph'); if (g) graphClick(e, g); };
  drawGraph();
}
function drawGraph() {
  const g = $('#a-graph'); if (!g || !A.review) return; const ev = A.review.evals, n = ev.length - 1; if (n < 1) return;
  const x = (i) => (i / n) * 400, y = (s) => 96 - (winPct(s) / 100) * 96;
  let d = `M0,96 `; ev.forEach((e, i) => (d += `L${x(i).toFixed(1)},${y(e.score).toFixed(1)} `)); d += 'L400,96 Z';
  g.innerHTML = `<rect width="400" height="96" fill="#1d2029"/><path d="${d}" fill="#e8e5de"/><line x1="0" y1="48" x2="400" y2="48" stroke="#e6bd5c" stroke-opacity=".5" stroke-dasharray="3 3"/><line x1="${x(A.cur)}" y1="0" x2="${x(A.cur)}" y2="96" stroke="#e6bd5c" stroke-width="2"/>`;
}
function graphClick(e, g) { const r = g.getBoundingClientRect(); goPly(Math.round(((e.clientX - r.left) / r.width) * A.moves.length)); }

// ================================================================== PLAY
const P = { chess: new Chess(), color: 'w', elo: 1600, playing: false, thinking: false, hints: 0, pre: null, preFen: null, token: 0, engine2: null, hist: [] };
P.board = new Board($('#p-board'), { legalFrom: legalFromFor(() => P.chess), onMove: (m) => playerMove(m) });
P.board.setInteractive(false); P.board.set(START);
const eloName = (e) => (e < 1450 ? 'Beginner' : e < 1750 ? 'Club player' : e < 2050 ? 'Strong club player' : e < 2350 ? 'Expert' : e < 2650 ? 'Master' : 'Grandmaster');
$('#p-elo').oninput = (e) => { P.elo = +e.target.value; $('#p-elo-l').textContent = P.elo; $('#p-elo-n').textContent = eloName(P.elo); };
$('#p-color').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; $$('#p-color button').forEach((x) => x.classList.toggle('on', x === b)); };
$('#p-bar').onchange = (e) => { $('#p-eval').hidden = !e.target.checked; };
function pBars() {
  const me = P.color, opp = other(me); playerbar($('#p-top'), opp, `Stockfish (${P.elo})`, eloName(P.elo)); playerbar($('#p-bot'), me, 'You', P.playing && P.chess.turn() === me ? '— your move' : '');
}
async function getPlayEngine() {
  if (P.engine2) return P.engine2;
  try { P.engine2 = await startBrowserEngine('/engine/'); } catch { P.engine2 = engine; } return P.engine2;
}
$('#p-start').onclick = async () => {
  const sel = $('#p-color .on').dataset.c; P.color = sel === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : sel;
  P.chess = new Chess(); P.playing = true; P.hints = 0; P.pre = null; P.hist = [];
  P.board.setFlipped(P.color === 'b'); P.board.set(START); P.board.setArrows([]); $('#p-coachbox').hidden = true; $('#p-verdict').hidden = true; P.fb = []; guide.reset(); renderPMoves();
  $('#p-hint').disabled = false; $('#p-undo').disabled = false; $('#p-resign').disabled = false; $('#p-analyze').disabled = false; $('#p-start').textContent = '↻ New game';
  pBars(); setPStatus();
  await getPlayEngine();
  if (P.chess.turn() !== P.color) await engineMove(); else beginUserTurn();
};
function setPStatus(msg) {
  const ch = P.chess; const turn = ch.turn();
  if (!P.playing) return;
  if (ch.isGameOver()) return endGame();
  banner($('#p-banner'), '', turn, turn === P.color ? 'Your move' : 'Stockfish is thinking…', msg || (kingInCheck(ch) ? 'Check!' : `${P.chess.history().length} moves played`));
}
function endGame(text) {
  const ch = P.chess; let h = text, sub = '';
  if (!h) { if (ch.isCheckmate()) { const win = other(ch.turn()); h = win === P.color ? 'You win by checkmate! 🎉' : 'Checkmate — Stockfish wins'; } else { h = 'Draw'; sub = ch.isStalemate() ? 'Stalemate' : ch.isThreefoldRepetition() ? 'Threefold repetition' : ch.isInsufficientMaterial() ? 'Insufficient material' : 'Fifty-move rule'; } }
  P.playing = false; P.board.setInteractive(false); banner($('#p-banner'), h.includes('win by') ? 'good' : h.includes('wins') || h.includes('resign') ? 'bad' : '', ch.turn(), h, sub || 'Press “Analyze game” for a full review.');
  $('#p-hint').disabled = true; $('#p-undo').disabled = true; $('#p-resign').disabled = true; pBars();
  setTimeout(() => play(h.includes('win by') ? 'win' : h.includes('wins') || h.includes('resign') ? 'lose' : 'draw'), 350);
}
function renderPMoves() {
  const hist = P.chess.history(); let h = '';
  for (let i = 0; i < hist.length; i++) { if (i % 2 === 0) h += `<span class="n">${i / 2 + 1}.</span>`; h += `<span class="m ${P.fb && P.fb[i] ? 'cls-' + P.fb[i] : ''}">${esc(hist[i])}</span>`; }
  $('#p-moves').innerHTML = h || '<span class="muted small" style="grid-column:1/-1">The game has not started.</span>'; $('#p-moves').scrollTop = 1e6;
}
async function beginUserTurn() {
  P.board.setInteractive(true); pBars(); setPStatus();
  const fen = P.chess.fen(); const token = ++P.token; P.pre = null; P.preFen = fen;
  const e = engine || (await engineReady); if (!e) return;
  let gsent = false;
  const res = await e.analyze({ fen, depth: 16, multipv: 3, onInfo: (lines, depth) => { if (token === P.token) { P.pre = lines.slice(); if ($('#p-bar').checked) setEvalBar('p', lines[0].score); if (depth >= 12 && !gsent) { gsent = true; guide.setBest({ fen, lines: lines.slice() }); } } } });
  if (token === P.token) {
    P.pre = res.lines; if ($('#p-bar').checked && res.lines[0]) setEvalBar('p', res.lines[0].score); guide.setBest({ fen, lines: res.lines });
    if ($('#p-auto').checked && res.lines.length && P.playing) showBest(fen, res.lines, 'Best move for you now', 'best');
  }
}
function showBest(fen, lines, title, cls) {
  const ex = explainMove(fen, lines[0], lines.slice(1)); P.board.setArrows([{ from: ex.from, to: ex.to, cls: cls || 'hint' }]);
  renderCoach($('#p-coachbox'), ex, { title });
}
P.fb = [];
async function playerMove(m) {
  if (!P.playing || P.thinking) return; const fen = P.chess.fen(); const pre = P.preFen === fen ? P.pre : null; const u = uci(m);
  let r; try { r = P.chess.move(m); } catch { P.board.set(fen); return; }
  P.thinking = true; P.board.setInteractive(false); P.board.setArrows([]); P.token++; const idx = P.chess.history().length - 1; playSan(r.san);
  const gkey = guide.setLast({ fen, uci: u, who: 'You' }); const jp = judge(fen, u, { pre });
  jp.then((j) => { if (j) guide.setVerdict(gkey, verdictCompact({ fen, uciPlayed: u, ...j })); });
  await P.board.animate(m.from, m.to); P.board.set(P.chess.fen(), { last: { from: m.from, to: m.to }, check: kingInCheck(P.chess) }); renderPMoves();
  if ($('#p-coach').checked) coachFeedback(fen, u, r, jp, idx);
  if (P.chess.isGameOver()) { P.thinking = false; return endGame(); }
  await engineMove();
}
async function coachFeedback(fen, u, r, jp, idx) {
  try {
    const box = $('#p-verdict'); box.hidden = false; box.innerHTML = '<div class="empty">Judging your move…</div>';
    const j = await jp; if (!j) return; const { best, played, others } = j;
    const mover = fen.split(' ')[1], sg = mover === 'w' ? 1 : -1; const pm = (x) => (sg === 1 ? winPct(x) : 100 - winPct(x));
    const c = classify(pm(best.score), pm(played.score), best.pv[0] === u); P.fb[idx] = c.id; renderPMoves();
    box.innerHTML = verdictHTML({ fen, uciPlayed: u, best, played, others });
    playFeedbackSound(c.id);
  } catch (err) { console.error(err); }
}
async function engineMove() {
  P.thinking = true; setPStatus(); P.board.setInteractive(false);
  const e = await getPlayEngine(); const fen = P.chess.fen();
  const res = await e.analyze({ fen, movetime: 300 + (P.elo > 2200 ? 700 : 300), elo: P.elo });
  if (!P.playing) { P.thinking = false; return; }
  const cpuKey = guide.setLast({ fen, uci: res.bestmove, who: `Stockfish ${P.elo}`, cpu: true });
  judge(fen, res.bestmove, { eng: P.engine2 }).then((j) => { if (j) guide.setVerdict(cpuKey, verdictCompact({ fen, uciPlayed: res.bestmove, ...j, cpu: true, elo: P.elo })); });
  const m = uciToMove(res.bestmove); await sleep(150);
  let r; try { r = P.chess.move(m); } catch { P.thinking = false; return; }
  playSan(r.san); await P.board.animate(m.from, m.to); P.board.set(P.chess.fen(), { last: { from: m.from, to: m.to }, check: kingInCheck(P.chess) }); renderPMoves(); P.thinking = false;
  if (P.chess.isGameOver()) return endGame();
  beginUserTurn();
}
$('#p-hint').onclick = async () => {
  if (!P.playing || P.thinking || P.chess.turn() !== P.color) return; P.hints++;
  const fen = P.chess.fen(); const e = engine || (await engineReady); if (!e) return;
  let best = P.preFen === fen && P.pre && P.pre[0] && (P.pre[0].depth || 0) >= 12 ? P.pre : null;
  if (!best) best = (await e.analyze({ fen, depth: 16, multipv: 3 })).lines;
  play('hint'); showBest(fen, best, 'Hint — best move for you', 'hint');
};
$('#p-undo').onclick = () => {
  if (!P.playing || P.thinking) return; const n = P.chess.history().length; if (n < 1) return; P.token++;
  P.chess.undo(); if (P.chess.turn() !== P.color && P.chess.history().length) P.chess.undo(); P.fb.length = P.chess.history().length;
  P.board.set(P.chess.fen(), { check: kingInCheck(P.chess) }); P.board.setArrows([]); renderPMoves();
  if (P.chess.turn() === P.color) beginUserTurn(); else engineMove();
};
$('#p-resign').onclick = () => { if (P.playing) { P.chess.header('Result', P.color === 'w' ? '0-1' : '1-0'); endGame('You resigned'); } };
$('#p-analyze').onclick = () => {
  const hist = P.chess.history(); if (!hist.length) return toast('Play a few moves first.');
  const pgn = (() => { const c = new Chess(); hist.forEach((s) => c.move(s)); c.setHeader('White', P.color === 'w' ? 'You' : `Stockfish (${P.elo})`); c.setHeader('Black', P.color === 'b' ? 'You' : `Stockfish (${P.elo})`); return c.pgn(); })();
  $('#a-input').value = pgn; show('analyze'); loadText(pgn); A.flipped = P.color === 'b'; A.board.setFlipped(A.flipped); setTimeout(() => $('#a-review').click(), 300);
};
$('#p-elo').dispatchEvent(new Event('input'));

// ------------------------------------------------------------------ boot
A.board.set(START); updBars(); renderMoves();
playerbar($('#p-top'), 'b', 'Stockfish', 'Pick a side and press Start'); playerbar($('#p-bot'), 'w', 'You', '');
loadPuzzles();
const h = location.hash.slice(1); if (['train', 'analyze', 'play'].includes(h)) show(h);
window.addEventListener('hashchange', () => { const x = location.hash.slice(1); if (['train', 'analyze', 'play'].includes(x) && x !== state.view) show(x); });
window.__gma = { T, A, P };
