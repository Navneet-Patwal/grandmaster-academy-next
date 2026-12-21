# ♞ Grandmaster Academy (Next.js)

A free, in-browser chess trainer and analyzer. Practise tactics, review any game move by move, and play Stockfish with a coach that explains *why* moves are good or bad. Next.js (App Router) port of the original static app.

No account, no backend, no API keys. [Stockfish 19](https://github.com/official-stockfish/Stockfish) (WebAssembly) runs in the visitor's browser.

## Features
- **Train:** 105 puzzles (easy/medium/hard), rating, streak, 3-step hints, full explanations.
- **Analyze:** paste a PGN/FEN, step through moves, per-move verdict (Best … Blunder) with the reason and the better alternative, full-game review with accuracy and eval graph.
- **Play:** Stockfish at adjustable strength with live coaching, hints, take-back and a one-click handoff to Analyze.
- **Floating Move Guide:** draggable widget that explains what the last move did for both you and the CPU, and the best move right now.
- Sound effects, four board themes, drag-or-click moves.

## Getting started

```bash
npm install
npm run dev        # http://localhost:3000
```

Production:

```bash
npm run build
npm start
```


## Structure
```
app/layout.js, page.js     Next.js shell, metadata, fonts
app/globals.css            Theme, board themes, widget styles
components/ChessApp.jsx    Page markup (client component); boots the app in useEffect
lib/app.js                 Train / Analyze / Play logic
lib/board.js               Board rendering, drag/click, arrows, SVG pieces
lib/engine.js              UCI wrapper around Stockfish (Web Worker)
lib/explain.js             Move explanations, classification
lib/guide.js               Floating Move Guide
lib/sound.js               Web Audio sound effects
lib/chess.js               chess.js (rules and move generation)
public/engine/             Stockfish 19 lite WASM + asm.js fallback
public/puzzles.json        Puzzle set
```

## Notes
- Stockfish is GPL-3.0 and chess.js is BSD-2-Clause; keep their notices.
- Privacy: ratings and settings stay in your browser's localStorage. The only external request is Google Fonts.
