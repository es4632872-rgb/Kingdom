// Kingdom Chess — motor dos bots (alfa-beta + quiescência + tabelas de posição)
// Usado tanto dentro de um Web Worker quanto na thread principal (fallback).
function makeEngine(Chess) {
  const VAL = { p: 100, n: 320, b: 335, r: 500, q: 920, k: 0 };
  // tabelas do ponto de vista das brancas, índice 0 = a8
  const PST = {
    p: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,22,22,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
    n: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
    b: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
    r: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
    q: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
    k: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
    ke: [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50],
  };
  const MATE = 100000;
  let nodes = 0, deadline = 0, stopped = false;

  function evaluate(ch) {
    const board = ch.board();
    let score = 0, mat = 0;
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const pc = board[r][f];
      if (pc && pc.type !== 'k' && pc.type !== 'p') mat += VAL[pc.type];
    }
    const endgame = mat <= 1600;
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const pc = board[r][f];
      if (!pc) continue;
      const idx = pc.color === 'w' ? r * 8 + f : (7 - r) * 8 + f;
      const t = pc.type === 'k' && endgame ? 'ke' : pc.type;
      const v = VAL[pc.type] + PST[t][idx];
      score += pc.color === 'w' ? v : -v;
    }
    return ch.turn() === 'w' ? score : -score;
  }

  function order(moves) {
    for (const m of moves) {
      let s = 0;
      if (m.captured) s += 10 * VAL[m.captured] - VAL[m.piece] + 1000;
      if (m.promotion) s += 900;
      if (m.san.includes('+')) s += 50;
      m._s = s;
    }
    return moves.sort((a, b) => b._s - a._s);
  }

  function quiesce(ch, alpha, beta, qd) {
    nodes++;
    const stand = evaluate(ch);
    if (stand >= beta) return beta;
    if (alpha < stand) alpha = stand;
    if (qd <= 0) return alpha;
    const caps = order(ch.moves({ verbose: true }).filter(m => m.captured || m.promotion));
    for (const m of caps) {
      ch.move(m);
      const sc = -quiesce(ch, -beta, -alpha, qd - 1);
      ch.undo();
      if (sc >= beta) return beta;
      if (sc > alpha) alpha = sc;
    }
    return alpha;
  }

  function negamax(ch, depth, alpha, beta, ply, qdepth) {
    if ((nodes & 511) === 0 && Date.now() > deadline) { stopped = true; }
    if (stopped) return 0;
    nodes++;
    const moves = ch.moves({ verbose: true });
    if (moves.length === 0) return ch.inCheck() ? -MATE + ply : 0;
    if (ply > 0 && (ch.isInsufficientMaterial() || ch.isThreefoldRepetition())) return 0;
    if (depth <= 0) return qdepth > 0 ? quiesce(ch, alpha, beta, qdepth) : evaluate(ch);
    order(moves);
    let best = -Infinity;
    for (const m of moves) {
      ch.move(m);
      const sc = -negamax(ch, depth - 1, -beta, -alpha, ply + 1, qdepth);
      ch.undo();
      if (stopped) return 0;
      if (sc > best) best = sc;
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) break;
    }
    return best;
  }

  // level: { depth, time, random (0..1 chance of random move), noise (cp), qdepth }
  function search(fen, level) {
    const ch = new Chess(fen);
    const moves = ch.moves({ verbose: true });
    if (!moves.length) return null;
    const pick = m => ({ from: m.from, to: m.to, promotion: m.promotion || undefined });
    if (moves.length === 1) return pick(moves[0]);
    if (level.random && Math.random() < level.random) {
      // lance "humano": prefere capturas às vezes
      const caps = moves.filter(m => m.captured);
      const pool = caps.length && Math.random() < 0.5 ? caps : moves;
      return pick(pool[Math.floor(Math.random() * pool.length)]);
    }
    nodes = 0; stopped = false; deadline = Date.now() + (level.time || 2000);
    order(moves);
    let bestMove = moves[0], scored = [];
    for (let d = 1; d <= level.depth; d++) {
      let alpha = -Infinity, cur = [], localBest = null, localScore = -Infinity;
      for (const m of moves) {
        ch.move(m);
        const sc = level.noise ? -negamax(ch, d - 1, -Infinity, Infinity, 1, level.qdepth || 0) : -negamax(ch, d - 1, -Infinity, -alpha + 1, 1, level.qdepth || 0);
        ch.undo();
        if (stopped) break;
        cur.push({ m, sc });
        if (sc > localScore) { localScore = sc; localBest = m; }
        if (sc > alpha) alpha = sc;
      }
      if (stopped && d > 1) break;
      if (localBest) { bestMove = localBest; scored = cur; }
      // reordena para a próxima iteração
      moves.sort((a, b) => (a === bestMove ? -1 : b === bestMove ? 1 : 0));
      if (localScore > MATE - 100) break;
    }
    if (level.noise && scored.length > 1) {
      let best = null, bs = -Infinity;
      for (const { m, sc } of scored) {
        const v = sc + (Math.random() * 2 - 1) * level.noise;
        if (v > bs) { bs = v; best = m; }
      }
      // nunca deixa passar um mate
      const top = scored.reduce((a, b) => (b.sc > a.sc ? b : a));
      if (top.sc > MATE - 100) best = top.m;
      bestMove = best;
    }
    return pick(bestMove);
  }

  return { search };
}
if (typeof self !== 'undefined' && typeof window === 'undefined') {
  const engine = makeEngine(Chess);
  self.onmessage = (e) => {
    const { id, fen, level } = e.data;
    let move = null;
    try { move = engine.search(fen, level); } catch (err) { move = null; }
    self.postMessage({ id, move });
  };
}
