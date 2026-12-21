'use client';
import { useEffect } from 'react';

export default function ChessApp() {
  useEffect(() => {
    // The imperative chess app wires itself to the markup below (ids), once, on the client.
    import('../lib/app.js');
  }, []);
  return (
    <>
<header>
  <div className="brand"><span className="logo" id="logo"></span><span>Grandmaster Academy <small>Train · Analyze · Play</small></span></div>
  <nav id="nav">
    <button data-view="train" className="on">Train</button>
    <button data-view="analyze">Analyze</button>
    <button data-view="play">Play</button>
  </nav>
  <div className="spacer"></div>
  <span className="pill" id="engine-pill"><i></i><span>Starting engine…</span></span>
  <button className="pill" id="snd" title="Sound effects" aria-label="Toggle sound" style={{ cursor: 'pointer', color: 'inherit' }}>🔊 Sound</button>
  <select id="theme" aria-label="Board theme">
    <option value="slate">Slate board</option><option value="walnut">Walnut board</option><option value="forest">Forest board</option><option value="midnight">Midnight board</option>
  </select>
</header>

<main>

<section className="view on" id="view-train">
  <div className="left"><div className="board-col">
    <div className="playerbar" id="t-top"></div>
    <div className="board-wrap"><div className="board" id="t-board"></div></div>
    <div className="playerbar" id="t-bot"></div>
  </div></div>
  <div className="right">
    <div className="banner" id="t-banner"><span className="turn w"></span><div><h2>Loading puzzles…</h2><p>Hang tight.</p></div></div>
    <div className="panel">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="seg" id="t-diff"><button data-d="any" className="on">Any</button><button data-d="easy">Easy</button><button data-d="medium">Medium</button><button data-d="hard">Hard</button></div>
        <div className="chips" id="t-themes"></div>
      </div>
      <div className="stats">
        <div className="stat"><b id="s-rating">1200</b><span>Rating</span></div>
        <div className="stat"><b id="s-streak">0</b><span>Streak</span></div>
        <div className="stat"><b id="s-solved">0</b><span>Solved</span></div>
        <div className="stat"><b id="s-acc">–</b><span>Accuracy</span></div>
      </div>
      <div className="gap"></div>
      <div className="row">
        <button className="btn" id="t-hint">💡 Hint</button>
        <button className="btn" id="t-solution">Show solution</button>
        <button className="btn ghost" id="t-skip">Skip →</button>
        <button className="btn primary" id="t-next" hidden>Next puzzle →</button>
      </div>
    </div>
    <div className="panel" id="t-hintbox" hidden><h3>How a grandmaster starts thinking</h3><ol className="check-list" id="t-checklist"></ol></div>
    <div className="panel coach" id="t-coach" hidden></div>
  </div>
</section>


<section className="view" id="view-analyze">
  <div className="left">
    <div className="evalbar" id="a-eval"><span className="lbl top" id="a-eval-b"></span><div className="w" id="a-eval-w"></div><span className="lbl bot" id="a-eval-t"></span></div>
    <div className="board-col">
      <div className="playerbar" id="a-top"></div>
      <div className="board-wrap"><div className="board" id="a-board"></div></div>
      <div className="playerbar" id="a-bot"></div>
      <div className="toolbar">
        <button className="btn sm" id="a-flip">⇅ Flip</button>
        <button className="btn sm" id="a-arrows">Arrows: on</button>
        <button className="btn sm" id="a-copy">Copy PGN</button>
        <button className="btn sm" id="a-reset">New board</button>
      </div>
    </div>
  </div>
  <div className="right">
    <div className="panel">
      <h3>Load a game or position</h3>
      <textarea id="a-input" placeholder="Paste a PGN (with or without headers) or a FEN here…" spellCheck={false}></textarea>
      <div className="row" style={{ marginTop: '10px' }}>
        <button className="btn primary" id="a-load">Load</button>
        <button className="btn" id="a-example">Try “The Opera Game”</button>
        <span className="muted small">Or just move the pieces on the board.</span>
      </div>
    </div>
    <div className="panel" id="a-linespanel"><h3>Engine <span className="depth" id="a-depth"></span></h3><div className="lines" id="a-lines"><div className="empty">Waiting for the engine…</div></div></div>
    <div className="panel verdict" id="a-verdict"><div className="empty">Step through the moves with ← → (or play a move on the board) and I will tell you whether each move was good or bad, and why.</div></div>
    <div className="panel coach" id="a-coach"><div className="empty">The coach will explain the best move here.</div></div>
    <div className="panel">
      <h3>Moves</h3>
      <div className="moves" id="a-moves"></div>
      <div className="nav"><button className="btn" id="a-first">⏮</button><button className="btn" id="a-prev">◀</button><button className="btn" id="a-next">▶</button><button className="btn" id="a-last">⏭</button></div>
      <div className="gap"></div>
      <button className="btn primary" id="a-review">⚡ Review whole game</button>
      <div className="progress" id="a-prog" hidden><i></i></div>
      <div id="a-report"></div>
    </div>
  </div>
</section>


<section className="view" id="view-play">
  <div className="left">
    <div className="evalbar" id="p-eval" hidden><span className="lbl top" id="p-eval-b"></span><div className="w" id="p-eval-w"></div><span className="lbl bot" id="p-eval-t"></span></div>
    <div className="board-col">
      <div className="playerbar" id="p-top"></div>
      <div className="board-wrap"><div className="board" id="p-board"></div></div>
      <div className="playerbar" id="p-bot"></div>
    </div>
  </div>
  <div className="right">
    <div className="banner" id="p-banner"><span className="turn w"></span><div><h2>New game</h2><p>Choose your side and strength, then press Start.</p></div></div>
    <div className="panel">
      <h3>Game setup</h3>
      <div className="row"><span className="muted small" style={{ width: '64px' }}>You play</span>
        <div className="seg" id="p-color"><button data-c="w" className="on">White</button><button data-c="b">Black</button><button data-c="r">Random</button></div></div>
      <div className="gap"></div>
      <div className="row"><span className="muted small" style={{ width: '64px' }}>Opponent</span><div style={{ flex: '1' }}><input type="range" id="p-elo" min="1320" max="3000" step="40" defaultValue="1600" /><div className="row" style={{ justifyContent: 'space-between' }}><b id="p-elo-l">1600</b><span className="muted small" id="p-elo-n">Club player</span></div></div></div>
      <div className="gap"></div>
      <div className="row">
        <label className="row small muted" style={{ gap: '6px' }}><input type="checkbox" id="p-coach" defaultChecked /> Live coach feedback</label>
        <label className="row small muted" style={{ gap: '6px' }}><input type="checkbox" id="p-bar" /> Eval bar</label>
        <label className="row small muted" style={{ gap: '6px' }}><input type="checkbox" id="p-auto" /> Always show my best move</label>
      </div>
      <div className="gap"></div>
      <div className="row">
        <button className="btn primary" id="p-start">▶ Start game</button>
        <button className="btn" id="p-hint" disabled>💡 Hint</button>
        <button className="btn" id="p-undo" disabled>↶ Take back</button>
        <button className="btn" id="p-resign" disabled>Resign</button>
        <button className="btn" id="p-analyze" disabled>Analyze game</button>
      </div>
    </div>
    <div className="panel verdict" id="p-verdict" hidden></div>
    <div className="panel coach" id="p-coachbox" hidden></div>
    <div className="panel"><h3>Moves</h3><div className="moves" id="p-moves"></div></div>
  </div>
</section>
</main>
<div className="toast" id="toast"></div>
    </>
  );
}
