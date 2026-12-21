// "Why is this the best move?" — turns engine lines into a grandmaster-style explanation.
// Everything here is computed from the actual position with chess.js (no guessing):
// the engine decides WHAT is best, this module works out WHY (threats, tactics, plans).
import { Chess } from './chess.js';

const V = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const other = (c) => (c === 'w' ? 'b' : 'w');
const side = (c) => (c === 'w' ? 'White' : 'Black');
const FILES = 'abcdefgh';
const fileOf = (sq) => FILES.indexOf(sq[0]);
const rankOf = (sq) => +sq[1] - 1;
const sqOf = (f, r) => (f < 0 || f > 7 || r < 0 || r > 7 ? null : FILES[f] + (r + 1));
const art = (t) => (t === 'n' || t === 'b' ? 'a ' : t === 'q' || t === 'r' || t === 'p' || t === 'k' ? 'a ' : 'a ');

export function uciToMove(u) { return { from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }; }

export function sanOf(fen, uci) {
  const ch = new Chess(fen);
  try { return ch.move(uciToMove(uci)).san; } catch { return uci; }
}
export function pvToSan(fen, pv, max = 8) {
  const ch = new Chess(fen); const out = [];
  for (const u of pv.slice(0, max)) {
    try { const turn = ch.turn(), n = ch.moveNumber ? 0 : 0; const m = ch.move(uciToMove(u)); out.push(m.san); } catch { break; }
  }
  return out;
}
// "12. Nf3 Nc6 13. d4" style text for a PV starting from a FEN
export function pvText(fen, pv, max = 8) {
  const ch = new Chess(fen); const parts = fen.split(' '); let num = +parts[5] || 1; let turn = parts[1]; const out = [];
  let first = true;
  for (const u of pv.slice(0, max)) {
    let m; try { m = ch.move(uciToMove(u)); } catch { break; }
    if (turn === 'w') out.push(num + '. ' + m.san);
    else out.push((first ? num + '... ' : '') + m.san);
    if (turn === 'b') num++;
    turn = other(turn); first = false;
  }
  return out.join(' ');
}

// ---------- evaluation helpers ----------
export function winPct(score) {
  if (score.mate !== undefined) return score.mate > 0 ? 100 : score.mate < 0 ? 0 : 50;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * score.cp)) - 1);
}
export function fmtScore(score) {
  if (score.mate !== undefined) return (score.mate > 0 ? '+' : '-') + 'M' + Math.abs(score.mate);
  const v = score.cp / 100; return (v > 0 ? '+' : '') + v.toFixed(2);
}
export function cpOf(score) { return score.mate !== undefined ? Math.sign(score.mate) * (10000 - Math.abs(score.mate) * 10) : score.cp; }
export function evalWords(score, forColor = 'w') {
  const s = forColor === 'w' ? 1 : -1;
  if (score.mate !== undefined) { const m = score.mate * s; return m > 0 ? `${side(forColor)} is winning by force (mate in ${Math.abs(m)})` : `${side(other(forColor))} is winning by force (mate in ${Math.abs(m)})`; }
  const c = score.cp * s, a = Math.abs(c);
  const who = c > 0 ? side(forColor) : side(other(forColor));
  if (a < 25) return 'The position is dead equal';
  if (a < 70) return `Roughly equal, ${who} has a slight edge`;
  if (a < 150) return `${who} is a bit better`;
  if (a < 300) return `${who} is clearly better`;
  if (a < 600) return `${who} is winning`;
  return `${who} is completely winning`;
}
export function moveAccuracy(winBefore, winAfter) { // mover's win% before/after
  const d = Math.max(0, winBefore - winAfter);
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * d) - 3.1669));
}
export function classify(winBefore, winAfter, isBest) {
  const d = winBefore - winAfter;
  if (isBest || d <= 0.5) return { id: 'best', label: 'Best', sym: '★' };
  if (d <= 2) return { id: 'excellent', label: 'Excellent', sym: '!' };
  if (d <= 5) return { id: 'good', label: 'Good', sym: '✓' };
  if (d <= 10) return { id: 'inaccuracy', label: 'Inaccuracy', sym: '?!' };
  if (d <= 20) return { id: 'mistake', label: 'Mistake', sym: '?' };
  return { id: 'blunder', label: 'Blunder', sym: '??' };
}

// ---------- board helpers ----------
function pieces(ch, color) {
  const out = [];
  ch.board().forEach((row, r) => row.forEach((p, f) => { if (p && (!color || p.color === color)) out.push({ sq: FILES[f] + (8 - r), type: p.type, color: p.color }); }));
  return out;
}
export function material(ch, color) { return pieces(ch, color).reduce((s, p) => s + (p.type === 'k' ? 0 : V[p.type]), 0); }
function minVal(ch, sqs) { return sqs.reduce((m, s) => Math.min(m, V[ch.get(s).type]), 999); }

// A piece is "en prise" when the opponent can win material by capturing it.
function enPrise(ch, sq) {
  const p = ch.get(sq); if (!p || p.type === 'k') return null;
  const atk = ch.attackers(sq, other(p.color)); if (!atk.length) return null;
  const def = ch.attackers(sq, p.color);
  if (!def.length) return { hanging: true, gain: V[p.type], by: atk };
  const low = minVal(ch, atk);
  if (low < V[p.type]) return { hanging: false, gain: V[p.type] - low, by: atk };
  return null;
}
function describePiece(p, sq) { return `${NAME[p.type]} on ${sq}`; }

function scanThreats(attackerCh, victim) {
  const threats = [];
  for (const m of attackerCh.moves({ verbose: true })) {
    const t = new Chess(attackerCh.fen()); t.move(m);
    if (t.isCheckmate()) { threats.push({ kind: 'mate', san: m.san, from: m.from, to: m.to, gain: 100 }); continue; }
    if (m.captured) {
      const recapt = t.attackers(m.to, victim);
      const gain = recapt.length ? V[m.captured] - V[m.piece] : V[m.captured];
      if (gain > 0) threats.push({ kind: 'capture', san: m.san, from: m.from, to: m.to, target: m.captured, gain });
    }
  }
  return threats;
}
// What is the opponent threatening if I "pass"?
export function findThreats(fen) {
  const ch = new Chess(fen);
  const me = ch.turn();
  if (ch.isCheck()) return { inCheck: true, threats: [] };
  const parts = fen.split(' '); parts[1] = other(me); parts[3] = '-';
  let opp; try { opp = new Chess(parts.join(' ')); } catch { return { inCheck: false, threats: [] }; }
  const threats = scanThreats(opp, me);
  // de-dup by target square
  const seen = new Set(); const uniq = threats.filter((t) => { const k = t.kind + t.to; if (seen.has(k)) return false; seen.add(k); return true; });
  return { inCheck: false, threats: uniq.slice(0, 4) };
}

// forcing moves available to the side to move (checks, captures) — the GM's first scan
export function forcingMoves(fen) {
  const ch = new Chess(fen); const checks = [], captures = [];
  for (const m of ch.moves({ verbose: true })) {
    const t = new Chess(fen); t.move(m);
    if (m.san.includes('#') || m.san.includes('+')) checks.push(m.san);
    if (m.captured) captures.push(m.san);
  }
  return { checks, captures };
}

// ray helpers
const DIRS = { b: [[1, 1], [1, -1], [-1, 1], [-1, -1]], r: [[1, 0], [-1, 0], [0, 1], [0, -1]] };
DIRS.q = [...DIRS.b, ...DIRS.r];
function rayTargets(ch, from, type) {
  // returns for each direction: first two pieces met [{sq,piece}, ...]
  const out = [];
  for (const [df, dr] of DIRS[type] || []) {
    let f = fileOf(from) + df, r = rankOf(from) + dr; const met = [];
    while (sqOf(f, r) && met.length < 2) {
      const s = sqOf(f, r), p = ch.get(s);
      if (p) met.push({ sq: s, p });
      f += df; r += dr;
    }
    out.push(met);
  }
  return out;
}
function attackedEnemyPieces(ch, from, color) {
  // enemy pieces attacked by the piece standing on `from` (uses attackers() on each enemy square)
  return pieces(ch, other(color)).filter((p) => ch.attackers(p.sq, color).includes(from));
}

function isPassed(ch, sq, color) {
  const f = fileOf(sq), r = rankOf(sq);
  for (const p of pieces(ch, other(color))) {
    if (p.type !== 'p') continue;
    if (Math.abs(fileOf(p.sq) - f) <= 1 && (color === 'w' ? rankOf(p.sq) > r : rankOf(p.sq) < r)) return false;
  }
  return true;
}
function gamePhase(ch, fullmove) {
  const heavy = pieces(ch).filter((p) => p.type !== 'p' && p.type !== 'k');
  const total = heavy.reduce((s, p) => s + V[p.type], 0);
  if (total <= 14) return 'endgame';
  if (fullmove <= 10 && total >= 36) return 'opening';
  return 'middlegame';
}
function backRank(color) { return color === 'w' ? 0 : 7; }

function matePattern(ch) { // ch is in checkmate; mated side = ch.turn()
  const loser = ch.turn(), winner = other(loser);
  const k = pieces(ch, loser).find((p) => p.type === 'k');
  const checkers = ch.attackers(k.sq, winner);
  const kf = fileOf(k.sq), kr = rankOf(k.sq);
  const nbrs = [];
  for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) if (df || dr) { const s = sqOf(kf + df, kr + dr); if (s) nbrs.push(s); }
  const own = nbrs.filter((s) => ch.get(s) && ch.get(s).color === loser).length;
  const checkerTypes = checkers.map((s) => ch.get(s).type);
  if (checkerTypes.length === 1 && checkerTypes[0] === 'n' && own >= nbrs.filter((s) => true).length - 3 && own >= 3) return 'a smothered mate: the king is boxed in by its own pieces and a knight delivers the final blow';
  if (kr === backRank(loser) && checkerTypes.some((t) => t === 'r' || t === 'q') && checkers.some((s) => rankOf(s) === kr)) return 'a back-rank mate: the king has no escape squares behind its own pawns';
  if (checkerTypes.length >= 2) return 'a double-check mate';
  if (checkerTypes[0] === 'q' && ch.attackers(checkers[0], winner).length) return 'a queen mate protected by another piece';
  return 'checkmate';
}

// ---------- the main explainer ----------
// line: {score, pv:[uci...]}  alts: other engine lines (multipv)
export function explainMove(fen, line, alts = [], opts = {}) {
  const ch = new Chess(fen); const me = ch.turn(), opp = other(me);
  const uci = line.pv[0];
  const parts = fen.split(' '); const fullmove = +parts[5] || 1;
  const phase = gamePhase(ch, fullmove);
  const before = findThreats(fen);
  const mv = ch.move(uciToMove(uci)); // mutates ch -> now the position after the move
  const after = ch;
  const reasons = []; const themes = new Set();
  const used = new Set();
  const add = (key, text, theme) => { if (used.has(key)) return; used.add(key); reasons.push(text); if (theme) themes.add(theme); };
  const startBal = material(new Chess(fen), me) - material(new Chess(fen), opp);

  // --- PV simulation (material outcome, mate, sacrifice) ---
  const sim = new Chess(fen); let bal = [], mated = null;
  line.pv.slice(0, 12).forEach((u, i) => {
    try { sim.move(uciToMove(u)); } catch { return; }
    bal.push(material(sim, me) - material(sim, opp) - startBal);
    if (sim.isCheckmate() && !mated) mated = { ply: i + 1, pattern: matePattern(sim), by: i % 2 === 0 ? me : opp };
  });
  // use last "quiet" point: drop trailing capture-without-recapture artefacts by taking the value at an even ply count
  let final = 0;
  if (bal.length) { const idx = bal.length % 2 === 0 ? bal.length - 1 : Math.max(0, bal.length - 2); final = bal[idx]; if (bal.length === 1) final = bal[0]; }
  const minBal = Math.min(0, ...bal.slice(0, 4));
  const sacrificed = minBal <= -2 && (final >= 0 || mated?.by === me);

  const sc = line.score; const myMate = sc.mate !== undefined && (sc.mate > 0) === (me === 'w');
  // --- mate ---
  if (myMate && mated && mated.by === me) {
    const n = Math.ceil(mated.ply / 2);
    add('mate', `Forces checkmate in ${n}${n > 1 ? ' moves' : ''} — ${mated.pattern}.`, 'Mating attack');
  } else if (sc.mate !== undefined && !myMate) {
    add('mated', `Every other move runs into a forced checkmate, so this is the only way to survive.`, 'Defence');
  }

  if (!used.has('mate')) {
  // --- in check before ---
  if (before.inCheck) {
    add('check-escape', mv.captured ? `Gets out of check by capturing the checking piece.` : mv.piece === 'k' ? `Steps the king out of check.` : `Blocks the check.`, 'Defence');
  }

  // --- captures ---
  if (mv.captured) {
    const target = V[mv.captured], capt = V[mv.piece];
    const defenders = new Chess(fen).attackers(mv.to, opp);
    const free = !defenders.length || (mv.piece === 'k' ? false : false);
    if (!defenders.length && target >= 1) add('cap', `Wins ${art(mv.captured)}${NAME[mv.captured]} for free — it was undefended on ${mv.to}.`, 'Win material');
    else if (target > capt) add('cap', `Captures the ${NAME[mv.captured]} with a ${NAME[mv.piece]}: ${NAME[mv.captured]} is worth more, so the exchange wins material.`, 'Win material');
    else if (target === capt && !mated) {
      if (startBal >= 2) add('cap', `Trades off a ${NAME[mv.captured]}. When you're ahead in material, swapping pieces makes the advantage easier to convert.`, 'Simplify');
      else add('cap', `Exchanges the ${NAME[mv.captured]} on ${mv.to}, removing a key piece and keeping the initiative.`, 'Exchange');
    } else if (target < capt && sacrificed) add('cap', `A sacrifice: the ${NAME[mv.piece]} takes a ${NAME[mv.captured]} but will be lost — the point is what happens next.`, 'Sacrifice');
  }
  if (mv.promotion) add('promo', `Promotes the pawn to a ${NAME[mv.promotion]}.`, 'Promotion');

  // --- tactics created by the move ---
  const moved = after.get(mv.to);
  if (!mv.captured || true) {
    // fork
    const targets = attackedEnemyPieces(after, mv.to, me).filter((t) => {
      if (t.type === 'k') return true; const ep = enPrise(after, t.sq); return ep || V[t.type] > V[moved.type];
    });
    if (mv.piece !== 'k' && targets.length >= 2) {
      const list = targets.slice(0, 3).map((t) => describePiece(t, t.sq)).join(' and ');
      add('fork', `A fork: the ${NAME[moved.type]} on ${mv.to} attacks the ${list} at once — the opponent can't save everything.`, 'Fork');
    }
    // pin / skewer
    if (['b', 'r', 'q'].includes(moved.type)) {
      for (const met of rayTargets(after, mv.to, moved.type)) {
        if (met.length === 2 && met[0].p.color === opp && met[1].p.color === opp) {
          const A = met[0], B = met[1];
          if (B.p.type === 'k' && A.p.type !== 'k') add('pin', `Pins the ${NAME[A.p.type]} on ${A.sq} to the king — it can't move without exposing the king.`, 'Pin');
          else if (V[B.p.type] > V[A.p.type] && A.p.type !== 'k') add('pin', `Pins the ${NAME[A.p.type]} on ${A.sq} against the more valuable ${NAME[B.p.type]} on ${B.sq}.`, 'Pin');
          else if (V[A.p.type] > V[B.p.type] && B.p.type !== 'k' && A.p.type !== 'p' && (A.p.type === 'k' || enPrise(after, B.sq) || true) && V[A.p.type] >= 5) add('skewer', `A skewer: once the ${NAME[A.p.type]} on ${A.sq} moves away, the ${NAME[B.p.type]} on ${B.sq} falls.`, 'Skewer');
        }
      }
    }
    // discovered attack: my other sliders now hit something new
    const prevCh = new Chess(fen);
    for (const p of pieces(after, me)) {
      if (p.sq === mv.to || !['b', 'r', 'q'].includes(p.type)) continue;
      const oldT = new Set(attackedEnemyPieces(prevCh, p.sq === mv.from ? mv.from : p.sq, me).map((t) => t.sq));
      for (const t of attackedEnemyPieces(after, p.sq, me)) {
        if (!oldT.has(t.sq) && (V[t.type] >= 5 || t.type === 'k' || enPrise(after, t.sq))) {
          add('disc', `A discovered attack: moving the ${NAME[mv.piece]} unmasks your ${NAME[p.type]} on ${p.sq}, which now hits the ${NAME[t.type]} on ${t.sq}.`, 'Discovered attack');
        }
      }
    }
    // check
    if (after.isCheck() && !after.isCheckmate() && !used.has('mate')) add('check', `Gives check, forcing a reply and keeping the initiative.`, 'Check');
    // threats created (new en-prise enemy pieces not already described)
    if (!after.isCheck()) {
      const hang = pieces(after, opp).map((p) => ({ p, ep: enPrise(after, p.sq) })).filter((x) => x.ep && x.ep.by.some((s) => after.get(s)?.color === me));
      hang.sort((a, b) => b.ep.gain - a.ep.gain);
      if (hang.length && !used.has('fork') && !used.has('pin') && !used.has('skewer') && !used.has('disc') && !mv.captured && V[hang[0].p.type] >= 3)
        add('threat', `Creates a threat against the ${NAME[hang[0].p.type]} on ${hang[0].p.sq}${hang[0].ep.hanging ? ' (it is undefended)' : ''}.`, 'Threat');
    }
  }

  // --- defence: answers the opponent's threat ---
  if (!before.inCheck && before.threats.length) {
    const t = before.threats[0];
    const nowThreats = scanThreats(after, me); // the opponent is to move in `after`
    const still = (arr, x) => arr.find((y) => y.kind === x.kind && y.to === x.to);
    if (t.kind === 'mate') add('def', `Stops the threat of ${t.san} (checkmate).`, 'Defence');
    else if (!still(nowThreats, t) || mv.to === t.to || mv.from === t.to)
      add('def', `Deals with the opponent's threat (${t.san}) against your ${NAME[t.target]}.`, 'Defence');
  }

  // --- sacrifice ---
  if (sacrificed && !used.has('cap')) add('sac', `A sacrifice: it gives up material now, but the lines that follow win it back with interest.`, 'Sacrifice');

  // --- material outcome from PV ---
  if (!used.has('mate') && final >= 1 && !used.has('cap')) add('pvwin', `By force this wins material: after ${pvText(fen, line.pv, Math.min(line.pv.length, 6))} you come out ${final >= 3 ? 'a piece' : 'a pawn'} ahead.`, 'Win material');

  // --- positional / strategic ---
  const strategic = [];
  const homeRank = backRank(me);
  if (mv.flags.includes('k') || mv.flags.includes('q')) strategic.push([`Castles ${mv.flags.includes('k') ? 'kingside' : 'queenside'}: the king goes to safety and the rook joins the game.`, 'King safety']);
  else if ((mv.piece === 'n' || mv.piece === 'b') && rankOf(mv.from) === homeRank && phase !== 'endgame')
    strategic.push([`Develops the ${NAME[mv.piece]} from the back rank to ${mv.to}, where it controls more of the board. Getting every piece into play is the main job of the opening.`, 'Development']);
  if (mv.piece === 'p' && ['d4', 'e4', 'd5', 'e5'].includes(mv.to) && phase === 'opening') strategic.push([`Claims space in the centre with ${mv.to}; central pawns give your pieces room and cramp the opponent.`, 'Centre']);
  if (mv.piece === 'p' && isPassed(after, mv.to, me) && (phase !== 'opening')) strategic.push([`Pushes a passed pawn — nothing can stop it by pawns alone, so the opponent must keep a piece tied down to it.`, 'Passed pawn']);
  if (mv.piece === 'r') {
    const f = fileOf(mv.to); const myP = pieces(after, me).some((p) => p.type === 'p' && fileOf(p.sq) === f), opP = pieces(after, opp).some((p) => p.type === 'p' && fileOf(p.sq) === f);
    if (!myP && !opP) strategic.push([`Puts the rook on the open ${mv.to[0]}-file, where nothing blocks it.`, 'Open file']);
    else if (!myP && opP) strategic.push([`Places the rook on the semi-open ${mv.to[0]}-file, pressuring the enemy pawn there.`, 'Open file']);
    else if (rankOf(mv.to) === (me === 'w' ? 6 : 1)) strategic.push([`Invades the 7th rank — rooks on the 7th attack pawns and trap the king.`, 'Activity']);
  }
  if (mv.piece === 'n' && (me === 'w' ? rankOf(mv.to) >= 4 : rankOf(mv.to) <= 3)) {
    const sup = pieces(after, me).some((p) => p.type === 'p' && Math.abs(fileOf(p.sq) - fileOf(mv.to)) === 1 && (me === 'w' ? rankOf(p.sq) === rankOf(mv.to) - 1 : rankOf(p.sq) === rankOf(mv.to) + 1));
    const kickable = pieces(after, opp).some((p) => p.type === 'p' && Math.abs(fileOf(p.sq) - fileOf(mv.to)) === 1 && (opp === 'w' ? rankOf(p.sq) < rankOf(mv.to) : rankOf(p.sq) > rankOf(mv.to)));
    if (sup && !kickable) strategic.push([`Lands the knight on ${mv.to}, an outpost: supported by a pawn and impossible to chase away with pawns.`, 'Outpost']);
  }
  if (mv.piece === 'k' && phase === 'endgame') strategic.push([`In the endgame the king becomes a fighting piece — bringing it to ${mv.to} improves both attack and defence.`, 'King activity']);
  if (mv.piece === 'b' && /^(a1|h1|a8|h8|b2|g2|b7|g7)$/.test(mv.to)) strategic.push([`Puts the bishop on the long diagonal, aiming at the enemy king's side.`, 'Activity']);
  if (mv.piece === 'q' && phase === 'opening') strategic.push([`Early queen moves can be risky, but here the engine sees nothing the opponent can exploit.`, 'Caution']);
  if (reasons.length === 0 || (reasons.length === 1 && !myMate && themes.has('Defence') === false && themes.has('Check'))) for (const [t, th] of strategic) add('s' + th, t, th);

  }

  // --- fallback ---
  if (!reasons.length) {
    const second = alts[0];
    if (second && second.score) {
      const gap = Math.abs(cpOf(line.score) - cpOf(second.score)) / 100;
      add('fallback', gap >= 0.3 ? `A quiet but precise move: the next-best option is about ${gap.toFixed(1)} pawns worse. It improves the position without giving the opponent any targets.` : `Several moves are close here; this one keeps pieces coordinated and the structure healthy.`, 'Positional');
    } else add('fallback', `A precise positional move — it improves your pieces while keeping everything protected.`, 'Positional');
  }

  // headline
  let headline;
  const top = themes.has('Mating attack') ? 'Mating attack' : [...themes][0];
  const headlines = {
    'Mating attack': 'This move forces checkmate', Fork: 'This move forks the opponent\'s pieces', Pin: 'This move creates a decisive pin', Skewer: 'This move wins material with a skewer',
    'Discovered attack': 'This move uncovers a powerful attack', 'Win material': 'This move wins material', Sacrifice: 'A brilliant-style sacrifice', Defence: 'This move meets the opponent\'s threat',
    Check: 'A forcing check starts the attack', Threat: 'This move creates a strong threat', 'King safety': 'Time to tuck the king away', Development: 'Natural development', Centre: 'Fight for the centre',
    Simplify: 'Trade down to convert the advantage', Exchange: 'A useful exchange', Promotion: 'Promote!', 'Passed pawn': 'Push the passed pawn', 'Open file': 'Take the open file', Outpost: 'A superb outpost', 'King activity': 'Activate the king', Activity: 'Improve the piece', Caution: 'A principled choice', Positional: 'A precise positional move',
  };
  headline = headlines[top] || 'The best move';

  // alternatives table
  const sgn = me === 'w' ? 1 : -1;
  const altRows = alts.slice(0, 3).map((a) => {
    const aMate = a.score.mate !== undefined && (a.score.mate * sgn) > 0;
    return { uci: a.pv[0], san: sanOf(fen, a.pv[0]), score: a.score, scoreText: fmtScore(a.score),
      loss: Math.min(10, Math.max(0, (sgn * (cpOf(line.score) - cpOf(a.score))) / 100)), missesMate: myMate && !aMate };
  });

  return {
    san: mv.san, uci, piece: mv.piece, from: mv.from, to: mv.to, headline, reasons: reasons.slice(0, 4), themes: [...themes], phase,
    evalText: evalWords(line.score, 'w'), scoreText: fmtScore(line.score),
    threats: before.threats, inCheck: before.inCheck,
    line: pvText(fen, line.pv, 8), alts: altRows, mateIn: myMate && mated && mated.by === me ? Math.ceil(mated.ply / 2) : null,
  };
}


// Positional reasons why a quiet move is worse than the best one (no tactic refutes it)
function positionalFlaws(fen, playedUci, reply) {
  const out = []; const ch = new Chess(fen); const me = ch.turn(), opp = other(me);
  const phase = gamePhase(new Chess(fen), +fen.split(' ')[5] || 1);
  let mv; try { mv = ch.move(uciToMove(playedUci)); } catch { return out; }
  const castled = mv.flags.includes('k') || mv.flags.includes('q');
  if (phase === 'opening') {
    if (mv.piece === 'p' && ['f', 'g'].includes(mv.from[0]) && rankOf(mv.from) === (me === 'w' ? 1 : 6)) out.push(`Pushing the ${mv.from[0]}-pawn this early weakens the cover around your king and does nothing for your development.`);
    else if (mv.piece === 'p' && ['a', 'h'].includes(mv.from[0])) out.push(`A rim-pawn move spends a tempo without developing a piece or fighting for the centre.`);
    else if (mv.piece === 'q') out.push(`Bringing the queen out this early lets the opponent develop with tempo by attacking it.`);
    else if (mv.piece === 'n' && ['a', 'h'].includes(mv.to[0])) out.push(`A knight on the rim controls fewer squares and is badly placed ("a knight on the rim is dim").`);
    else if (mv.piece === 'k' && !castled) out.push(`Moving the king by hand loses your castling rights and leaves it exposed.`);
    else if (mv.piece === 'p' && !['d4', 'e4', 'd5', 'e5', 'c4', 'c5'].includes(mv.to)) out.push(`It doesn't develop a piece or fight for the centre, so the opponent gets a free hand there.`);
  } else if (mv.piece === 'k' && !castled && phase === 'middlegame') out.push(`Walking the king forward in the middlegame exposes it to attack.`);
  if (reply) {
    if (reply.piece === 'p' && ['d4', 'e4', 'd5', 'e5'].includes(reply.to) && phase === 'opening') out.push(`${side(opp)} answers ${reply.san}, grabbing the centre.`);
    else if ((reply.piece === 'n' || reply.piece === 'b') && phase === 'opening') out.push(`${side(opp)} gets a comfortable developing move (${reply.san}) and takes the initiative.`);
    else if (reply.san.includes('+')) out.push(`${side(opp)} gets the useful check ${reply.san} and seizes the initiative.`);
    else if (!out.length) out.push(`${side(opp)} replies ${reply.san} and ends up with the more active pieces.`);
  }
  return out;
}

// Why is the move that was actually played worse than the best one?
export function explainMistake(fen, playedLine, bestLine) {
  const ch = new Chess(fen); const me = ch.turn(), opp = other(me);
  const playedUci = playedLine.pv[0];
  const san = sanOf(fen, playedUci), bestSan = sanOf(fen, bestLine.pv[0]);
  const lossPct = (winPct(bestLine.score) - winPct(playedLine.score)) * (me === 'w' ? 1 : -1);
  const out = [];
  const startBal = material(ch, me) - material(ch, opp);
  const sim = new Chess(fen); let moves = [];
  playedLine.pv.slice(0, 8).forEach((u) => { try { moves.push(sim.move(uciToMove(u))); } catch {} });
  const bals = []; const s2 = new Chess(fen);
  playedLine.pv.slice(0, 8).forEach((u) => { try { s2.move(uciToMove(u)); bals.push(material(s2, me) - material(s2, opp) - startBal); } catch {} });
  const reply = moves[1];
  const sm = playedLine.score.mate;
  if (sm !== undefined && (sm > 0) !== (me === 'w')) out.push(`After ${san}, ${side(opp)} has a forced checkmate in ${Math.abs(sm)}${reply ? ` — starting with ${reply.san}` : ''}.`);
  else if (reply && reply.captured) {
    const g = V[reply.captured]; const p = new Chess(fen); p.move(uciToMove(playedUci));
    out.push(`${san} lets ${side(opp)} play ${reply.san}, winning your ${NAME[reply.captured]}${moves[0].captured ? ` (you only picked up a ${NAME[moves[0].captured]} in return)` : ''}.`);
  } else if (reply && reply.san.includes('+')) out.push(`${side(opp)} answers with the strong check ${reply.san}, grabbing the initiative.`);
  const fin = bals.length ? bals[Math.min(bals.length - 1, 3)] : 0;
  if (fin <= -2 && !out.length) out.push(`The lines after ${san} end with you down material (${pvText(fen, playedLine.pv, 5)}).`);
  if (!out.length) { const fl = positionalFlaws(fen, playedUci, reply); fl.slice(0, 2).forEach((x) => out.push(x)); }
  if (!out.length) out.push(`${san} isn't tactically bad, but it gives up some of your advantage — ${bestSan} keeps the position healthier.`);
  const be = explainMove(fen, bestLine, [], {});
  out.push(`The better idea was ${bestSan}: ${be.reasons[0] ? be.reasons[0][0].toLowerCase() + be.reasons[0].slice(1) : 'it is simply more accurate.'}`);
  return { san, bestSan, lossPct, reasons: out, refutation: reply ? reply.san : null };
}

// A short "how a GM thinks" scaffold for a position (used by Train mode hints).
export function thinkingChecklist(fen) {
  const t = findThreats(fen); const f = forcingMoves(fen);
  const lines = [];
  if (t.inCheck) lines.push('You are in check — list every way out first.');
  else if (t.threats.length) lines.push('Opponent threatens ' + t.threats.slice(0, 2).map((x) => x.san).join(', ') + '.');
  else lines.push('Opponent has no immediate threats — you can focus on your own plans.');
  if (f.checks.length) lines.push('Checks available: ' + f.checks.slice(0, 5).join(', '));
  if (f.captures.length) lines.push('Captures available: ' + f.captures.slice(0, 6).join(', '));
  return { threats: t.threats, checks: f.checks, captures: f.captures, lines };
}

// ---------------------------------------------------------------------------
// moveEffects: plain-language description of what ONE specific move physically does.
// Works for any move by either side; no engine needed. Returns {san, headline, bullets:[{kind,text}]}.
//   kinds: main | check | warn | threat | safe | plan
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const CEN4 = ['d4', 'e4', 'd5', 'e5'];
function reachCount(ch, sq) {
  const p = ch.get(sq); if (!p || !DIRS[p.type]) return 0; let n = 0;
  for (const [df, dr] of DIRS[p.type]) { let f = fileOf(sq) + df, r = rankOf(sq) + dr; while (sqOf(f, r)) { n++; if (ch.get(sqOf(f, r))) break; f += df; r += dr; } }
  return n;
}
function centreHold(ch, color) { return CEN4.filter((s) => (ch.get(s)?.color === color && ch.get(s)?.type === 'p') || ch.attackers(s, color).length > 0); }

export function moveEffects(fen, uci) {
  const b = new Chess(fen); const a = new Chess(fen); const me = a.turn(), opp = other(me);
  const mv = a.move(uciToMove(uci)); const P = NAME[mv.piece];
  const out = []; const add = (kind, text) => out.push({ kind, text });
  const fullmove = +fen.split(' ')[5] || 1; const phase = gamePhase(b, fullmove);

  // --- what physically happens
  if (mv.flags.includes('k') || mv.flags.includes('q')) {
    const ks = mv.flags.includes('k');
    add('main', `Castles ${ks ? 'kingside' : 'queenside'}: the king steps to ${mv.to} behind its pawns and the rook jumps to ${ks ? (me === 'w' ? 'f1' : 'f8') : (me === 'w' ? 'd1' : 'd8')}. That makes the king safer and activates the rook in one move.`);
  } else if (mv.captured) {
    const recapt = a.moves({ verbose: true }).filter((m) => m.to === mv.to && m.captured); const gain = V[mv.captured] - (recapt.length ? V[mv.piece] : 0);
    const cname = NAME[mv.captured];
    if (mv.flags.includes('e')) add('main', `Captures the pawn en passant: the ${P} goes ${mv.from} → ${mv.to} and the enemy pawn is removed.`);
    else if (!recapt.length) add('main', `Takes the ${cname} on ${mv.to} with the ${P}. Nothing can recapture, so it wins ${mv.captured === 'p' ? 'a pawn' : 'a ' + cname} for free.`);
    else if (V[mv.captured] > V[mv.piece]) add('main', `Takes the ${cname} on ${mv.to} with the ${P}. It can be recaptured, but a ${cname} is worth more than a ${P}, so this wins material overall.`);
    else if (V[mv.captured] === V[mv.piece]) add('main', `Trades the ${P} for the ${cname} on ${mv.to}. It's an even exchange, so what matters is the structure and activity that follow.`);
    else add('main', `Takes the ${cname} on ${mv.to}, but the ${P} can be recaptured and is worth more — this loses ${gain < 0 ? 'material' : 'some value'} unless something else justifies it.`);
  } else add('main', `Moves the ${P} from ${mv.from} to ${mv.to}.`);
  if (mv.promotion) add('main', `The pawn reaches the last rank and promotes to a ${NAME[mv.promotion]}.`);

  // --- check / mate
  if (a.isCheckmate()) add('check', `Checkmate! The king is attacked and has no escape.`);
  else if (a.isCheck()) add('check', `Gives check, so the opponent must respond immediately (the move is forcing).`);

  // --- risk to the moved piece
  const risk = enPrise(a, mv.to);
  if (risk && !a.isCheckmate()) {
    const low = risk.by.reduce((m, s) => (V[a.get(s).type] < V[a.get(m).type] ? s : m), risk.by[0]);
    add('warn', risk.hanging ? `Warning: the ${P} on ${mv.to} is attacked and nothing protects it, so it can simply be captured.` : `Warning: the ${P} on ${mv.to} can be captured by the less valuable ${NAME[a.get(low).type]} on ${low}, which would cost material.`);
  }
  // --- escapes a threat
  const wasHit = enPrise(b, mv.from);
  if (a.isCheckmate()) { /* nothing else matters */ }
  else if (wasHit && !risk && mv.piece !== 'k') add('safe', `Rescues the ${P}: it was under attack on ${mv.from} and is safe on ${mv.to}.`);
  else if (b.isCheck()) add('safe', mv.captured ? `Answers the check by removing the checking piece.` : mv.piece === 'k' ? `Answers the check by moving the king to safety.` : `Answers the check by blocking it.`);

  // --- what it now attacks
  if (!a.isCheckmate()) {
    const tg = pieces(a, opp).filter((p) => p.type !== 'k' && a.attackers(p.sq, me).includes(mv.to)).map((p) => {
      const defended = a.attackers(p.sq, opp).length > 0;
      return { p, st: !defended ? 'loose' : V[p.type] > V[mv.piece] ? 'bigger' : 'guarded' };
    }).sort((x, y) => (x.st === 'loose' ? 0 : x.st === 'bigger' ? 1 : 2) - (y.st === 'loose' ? 0 : y.st === 'bigger' ? 1 : 2) || V[y.p.type] - V[x.p.type]);
    const strong = tg.filter((t) => t.st !== 'guarded').slice(0, 3);
    for (const t of strong) add('threat', t.st === 'loose' ? `Now attacks the ${NAME[t.p.type]} on ${t.p.sq}, and it is undefended — a real threat to win it next move.` : `Now attacks the ${NAME[t.p.type]} on ${t.p.sq}, which is worth more than the ${P}, so the opponent has to deal with it.`);
    if (!strong.length && tg.length) add('threat', `Puts pressure on the ${tg.slice(0, 2).map((t) => `${NAME[t.p.type]} on ${t.p.sq}`).join(' and ')} (protected for now).`);
    if (strong.length >= 2 && mv.piece !== 'k') add('threat', `Attacking two things at once is a fork — the opponent can't save both.`);
    // pins / skewers by a slider
    if (['b', 'r', 'q'].includes(mv.piece)) for (const met of rayTargets(a, mv.to, mv.piece)) {
      if (met.length === 2 && met[0].p.color === opp && met[1].p.color === opp) {
        const A_ = met[0], B_ = met[1];
        if (B_.p.type === 'k' && A_.p.type !== 'k') add('threat', `Pins the ${NAME[A_.p.type]} on ${A_.sq}: it can't move because the king is directly behind it.`);
        else if (V[B_.p.type] > V[A_.p.type] && A_.p.type !== 'k') add('threat', `Pins the ${NAME[A_.p.type]} on ${A_.sq} against the more valuable ${NAME[B_.p.type]} on ${B_.sq}.`);
      }
    }
  }

  // --- protects something that was in danger
  for (const p of pieces(a, me)) {
    if (p.sq === mv.to || p.type === 'k') continue;
    const underFire = a.attackers(p.sq, opp).length > 0;
    const newDef = a.attackers(p.sq, me).includes(mv.to) && !b.attackers(p.sq, me).includes(mv.from);
    if (newDef && underFire && (!a.attackers(p.sq, me).filter((s) => s !== mv.to).length || enPrise(b, p.sq))) add('safe', `Protects the ${NAME[p.type]} on ${p.sq}, which was under attack.`);
  }
  // --- stops protecting something
  for (const p of pieces(a, me)) {
    if (p.sq === mv.to || p.type === 'k' || p.sq === mv.from) continue;
    if (b.attackers(p.sq, me).includes(mv.from) && !a.attackers(p.sq, me).length && a.attackers(p.sq, opp).length) add('warn', `Leaves the ${NAME[p.type]} on ${p.sq} without protection while it is attacked — the move stops guarding it.`);
  }

  // --- opens lines / activity
  let best = null;
  for (const p of pieces(a, me)) {
    if (p.sq === mv.to || !['b', 'r', 'q'].includes(p.type) || mv.flags.includes('k') || mv.flags.includes('q')) continue;
    const d = reachCount(a, p.sq) - reachCount(b, p.sq); if (d >= 2 && (!best || d > best.d)) best = { p, d, from: reachCount(b, p.sq), to: reachCount(a, p.sq) };
  }
  if (best) add('plan', `Opens a line for the ${NAME[best.p.type]} on ${best.p.sq}: it now controls ${best.to} squares instead of ${best.from}.`);
  if (['b', 'r', 'q'].includes(mv.piece)) { const r0 = reachCount(new Chess(fen), mv.from), r1 = reachCount(a, mv.to); if (r1 - r0 >= 3) add('plan', `The ${P} becomes much more active: it eyes ${r1} squares here versus ${r0} before.`); else if (r0 - r1 >= 4 && !mv.captured) add('plan', `The ${P} sees fewer squares here (${r1} versus ${r0} before) — a more passive spot.`); }
  const h0 = centreHold(b, me), h1 = centreHold(a, me);
  if (h1.length > h0.length) add('plan', `Strengthens the grip on the centre (now ${h1.filter((s) => !h0.includes(s)).join(', ')} ${h1.filter((s) => !h0.includes(s)).length > 1 ? 'are' : 'is'} controlled). The centre is where pieces get their best squares.`);
  if (phase === 'opening' && (mv.piece === 'n' || mv.piece === 'b') && rankOf(mv.from) === backRank(me)) add('plan', `Develops a piece: it leaves its starting square and joins the game, which is the main goal of the opening.`);
  if (mv.piece === 'p' && isPassed(a, mv.to, me) && !mv.captured) add('plan', `This pawn is now passed — no enemy pawn can stop it, so it becomes a long-term trump.`);
  if (mv.piece === 'p' && rankOf(mv.to) === (me === 'w' ? 6 : 1) && !mv.promotion) add('plan', `The pawn is one step from promotion.`);
  if (mv.piece === 'r') {
    const f = fileOf(mv.to); const mine = pieces(a, me).some((p) => p.type === 'p' && fileOf(p.sq) === f), theirs = pieces(a, opp).some((p) => p.type === 'p' && fileOf(p.sq) === f);
    if (!mine && !theirs) add('plan', `The rook takes the open ${mv.to[0]}-file where no pawns block it.`); else if (!mine && theirs) add('plan', `The rook uses the half-open ${mv.to[0]}-file to pressure the enemy pawn.`);
  }
  if (mv.piece === 'k' && !mv.flags.includes('k') && !mv.flags.includes('q') && phase === 'endgame') add('plan', `In the endgame the king is a strong piece, so bringing it forward helps.`);
  const castled = mv.flags.includes('k') || mv.flags.includes('q');
  if (mv.piece === 'k' && !castled && phase !== 'endgame' && !mv.captured && !b.isCheck()) add('warn', `Moving the king by hand loses castling rights and can leave it exposed.`);
  if (mv.piece === 'q' && phase === 'opening' && fullmove <= 6 && !a.isCheckmate()) add('warn', `Bringing the queen out early can cost time if the opponent develops with tempo against it.`);

  const order = { main: 0, check: 1, warn: 2, threat: 3, safe: 4, plan: 5 };
  out.sort((x, y) => order[x.kind] - order[y.kind]);
  const seen = new Set(); const bullets = out.filter((x) => (seen.has(x.text) ? false : seen.add(x.text))).slice(0, 7);
  return { san: mv.san, piece: mv.piece, from: mv.from, to: mv.to, bullets };
}
