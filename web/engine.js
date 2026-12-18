// engine.js - Strong Client-Side Chess Engine (Iterative Deepening + Alpha-Beta + Quiescence + TT)
// Runs 100% in the browser for static hosting (Vercel)

const CLIENT_START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const PIECE_VALUES = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0 };
const MATE_SCORE = 100000;

const PST_PAWN = [
   0,  0,  0,  0,  0,  0,  0,  0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
   5,  5, 10, 25, 25, 10,  5,  5,
   0,  0,  0, 20, 20,  0,  0,  0,
   5, -5,-10,  0,  0,-10, -5,  5,
   5, 10, 10,-20,-20, 10, 10,  5,
   0,  0,  0,  0,  0,  0,  0,  0
];

const PST_KNIGHT = [
  -50,-40,-30,-30,-30,-30,-40,-50,
  -40,-20,  0,  0,  0,  0,-20,-40,
  -30,  0, 10, 15, 15, 10,  0,-30,
  -30,  5, 15, 20, 20, 15,  5,-30,
  -30,  0, 15, 20, 20, 15,  0,-30,
  -30,  5, 10, 15, 15, 10,  5,-30,
  -40,-20,  0,  5,  5,  0,-20,-40,
  -50,-40,-30,-30,-30,-30,-40,-50
];

const PST_BISHOP = [
  -20,-10,-10,-10,-10,-10,-10,-20,
  -10,  0,  0,  0,  0,  0,  0,-10,
  -10,  0,  5, 10, 10,  5,  0,-10,
  -10,  5,  5, 10, 10,  5,  5,-10,
  -10,  0, 10, 10, 10, 10,  0,-10,
  -10, 10, 10, 10, 10, 10, 10,-10,
  -10,  5,  0,  0,  0,  0,  5,-10,
  -20,-10,-10,-10,-10,-10,-10,-20
];

const PST_ROOK = [
   0,  0,  0,  0,  0,  0,  0,  0,
   5, 10, 10, 10, 10, 10, 10,  5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
   0,  0,  0,  5,  5,  0,  0,  0
];

const PST_QUEEN = [
  -20,-10,-10, -5, -5,-10,-10,-20,
  -10,  0,  0,  0,  0,  0,  0,-10,
  -10,  0,  5,  5,  5,  5,  0,-10,
   -5,  0,  5,  5,  5,  5,  0, -5,
    0,  0,  5,  5,  5,  5,  0, -5,
  -10,  5,  5,  5,  5,  5,  0,-10,
  -10,  0,  5,  0,  0,  0,  0,-10,
  -20,-10,-10, -5, -5,-10,-10,-20
];

const PST_KING_MID = [
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -20,-30,-30,-40,-40,-30,-30,-20,
  -10,-20,-20,-20,-20,-20,-20,-10,
   20, 20,  0,  0,  0,  0, 20, 20,
   20, 30, 10,  0,  0, 10, 30, 20
];

const PST_KING_END = [
  -50,-40,-30,-20,-20,-30,-40,-50,
  -30,-20,-10,  0,  0,-10,-20,-30,
  -30,-10, 20, 30, 30, 20,-10,-30,
  -30,-10, 30, 40, 40, 30,-10,-30,
  -30,-10, 30, 40, 40, 30,-10,-30,
  -30,-10, 20, 30, 30, 20,-10,-30,
  -30,-30,  0,  0,  0,  0,-30,-30,
  -50,-30,-30,-30,-30,-30,-30,-50
];

const PST_MAP = { P: PST_PAWN, N: PST_KNIGHT, B: PST_BISHOP, R: PST_ROOK, Q: PST_QUEEN };

function sqToRC(sq) {
  return [8 - parseInt(sq[1], 10), sq.charCodeAt(0) - 97];
}

function rcToSq(r, c) {
  return "abcdefgh"[c] + (8 - r);
}

function pieceColor(p) {
  if (p === ".") return null;
  return p === p.toUpperCase() ? "w" : "b";
}

class ClientBoard {
  constructor(fen = CLIENT_START_FEN) {
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 4) throw new Error("Invalid FEN");
    const ranks = parts[0].split("/");
    if (ranks.length !== 8) throw new Error("Invalid FEN ranks");

    this.grid = [];
    for (let r = 0; r < 8; r++) {
      const row = [];
      for (const ch of ranks[r]) {
        if (ch >= "1" && ch <= "8") {
          for (let i = 0; i < parseInt(ch, 10); i++) row.push(".");
        } else {
          row.push(ch);
        }
      }
      if (row.length !== 8) throw new Error("Invalid FEN rank length");
      this.grid.push(row);
    }
    this.side = parts[1];
    this.castling = parts[2] || "-";
    this.ep = parts[3] === "-" ? null : parts[3];
    this.halfmove = parseInt(parts[4] || "0", 10);
    this.fullmove = parseInt(parts[5] || "1", 10);
  }

  clone() {
    const b = Object.create(ClientBoard.prototype);
    b.grid = this.grid.map((r) => r.slice());
    b.side = this.side;
    b.castling = this.castling;
    b.ep = this.ep;
    b.halfmove = this.halfmove;
    b.fullmove = this.fullmove;
    return b;
  }

  positionKey() {
    let s = "";
    for (let r = 0; r < 8; r++) s += this.grid[r].join("");
    return s + "|" + this.side + "|" + this.castling + "|" + (this.ep || "-");
  }

  getFen() {
    const ranks = [];
    for (let r = 0; r < 8; r++) {
      let s = "";
      let empty = 0;
      for (let c = 0; c < 8; c++) {
        const p = this.grid[r][c];
        if (p === ".") {
          empty++;
        } else {
          if (empty > 0) {
            s += empty;
            empty = 0;
          }
          s += p;
        }
      }
      if (empty > 0) s += empty;
      ranks.push(s);
    }
    return `${ranks.join("/")} ${this.side} ${this.castling || "-"} ${this.ep || "-"} ${this.halfmove} ${this.fullmove}`;
  }

  findKing(color) {
    const target = color === "w" ? "K" : "k";
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if (this.grid[r][c] === target) return [r, c];
      }
    }
    return null;
  }

  isSquareAttacked(row, col, byColor) {
    const white = byColor === "w";
    const pawn = white ? "P" : "p";
    const pr = white ? row + 1 : row - 1;
    if (pr >= 0 && pr < 8) {
      if (col - 1 >= 0 && this.grid[pr][col - 1] === pawn) return true;
      if (col + 1 < 8 && this.grid[pr][col + 1] === pawn) return true;
    }

    const knight = white ? "N" : "n";
    const kOffsets = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
    for (const [dr, dc] of kOffsets) {
      const r = row + dr, c = col + dc;
      if (r >= 0 && r < 8 && c >= 0 && c < 8 && this.grid[r][c] === knight) return true;
    }

    const king = white ? "K" : "k";
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const r = row + dr, c = col + dc;
        if (r >= 0 && r < 8 && c >= 0 && c < 8 && this.grid[r][c] === king) return true;
      }
    }

    const bishop = white ? "B" : "b";
    const rook = white ? "R" : "r";
    const queen = white ? "Q" : "q";

    for (const [dr, dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
      let r = row + dr, c = col + dc;
      while (r >= 0 && r < 8 && c >= 0 && c < 8) {
        const p = this.grid[r][c];
        if (p !== ".") {
          if (p === bishop || p === queen) return true;
          break;
        }
        r += dr; c += dc;
      }
    }

    for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
      let r = row + dr, c = col + dc;
      while (r >= 0 && r < 8 && c >= 0 && c < 8) {
        const p = this.grid[r][c];
        if (p !== ".") {
          if (p === rook || p === queen) return true;
          break;
        }
        r += dr; c += dc;
      }
    }

    return false;
  }

  inCheck(color = this.side) {
    const k = this.findKing(color);
    if (!k) return false;
    return this.isSquareAttacked(k[0], k[1], color === "w" ? "b" : "w");
  }

  pseudoLegalMoves() {
    const moves = [];
    const color = this.side;
    const white = color === "w";
    const enemy = white ? "b" : "w";

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = this.grid[r][c];
        if (p === "." || pieceColor(p) !== color) continue;
        const kind = p.toUpperCase();

        if (kind === "P") {
          const step = white ? -1 : 1;
          const startRow = white ? 6 : 1;
          const promoRow = white ? 0 : 7;
          const nr = r + step;
          if (nr >= 0 && nr < 8) {
            if (this.grid[nr][c] === ".") {
              if (nr === promoRow) {
                for (const pr of ["q", "r", "b", "n"]) moves.push({ fr: r, fc: c, tr: nr, tc: c, promo: pr });
              } else {
                moves.push({ fr: r, fc: c, tr: nr, tc: c, promo: null });
                if (r === startRow && this.grid[nr + step][c] === ".") {
                  moves.push({ fr: r, fc: c, tr: nr + step, tc: c, promo: null });
                }
              }
            }
            const epRC = this.ep ? sqToRC(this.ep) : null;
            for (const dc of [-1, 1]) {
              const nc = c + dc;
              if (nc < 0 || nc >= 8) continue;
              const target = this.grid[nr][nc];
              if (target !== "." && pieceColor(target) === enemy) {
                if (nr === promoRow) {
                  for (const pr of ["q", "r", "b", "n"]) moves.push({ fr: r, fc: c, tr: nr, tc: nc, promo: pr });
                } else {
                  moves.push({ fr: r, fc: c, tr: nr, tc: nc, promo: null });
                }
              } else if (target === "." && epRC && epRC[0] === nr && epRC[1] === nc) {
                moves.push({ fr: r, fc: c, tr: nr, tc: nc, promo: null });
              }
            }
          }
        } else if (kind === "N") {
          for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
            const nr = r + dr, nc = c + dc;
            if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
              const t = this.grid[nr][nc];
              if (t === "." || pieceColor(t) === enemy) moves.push({ fr: r, fc: c, tr: nr, tc: nc, promo: null });
            }
          }
        } else if (kind === "K") {
          for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
              if (dr === 0 && dc === 0) continue;
              const nr = r + dr, nc = c + dc;
              if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
                const t = this.grid[nr][nc];
                if (t === "." || pieceColor(t) === enemy) moves.push({ fr: r, fc: c, tr: nr, tc: nc, promo: null });
              }
            }
          }
          const row = white ? 7 : 0;
          if (r === row && c === 4) {
            const kFlag = white ? "K" : "k";
            const qFlag = white ? "Q" : "q";
            const rook = white ? "R" : "r";
            if (this.castling.includes(kFlag) && this.grid[row][7] === rook &&
                this.grid[row][5] === "." && this.grid[row][6] === "." &&
                !this.isSquareAttacked(row, 4, enemy) &&
                !this.isSquareAttacked(row, 5, enemy) &&
                !this.isSquareAttacked(row, 6, enemy)) {
              moves.push({ fr: row, fc: 4, tr: row, tc: 6, promo: null });
            }
            if (this.castling.includes(qFlag) && this.grid[row][0] === rook &&
                this.grid[row][1] === "." && this.grid[row][2] === "." && this.grid[row][3] === "." &&
                !this.isSquareAttacked(row, 4, enemy) &&
                !this.isSquareAttacked(row, 3, enemy) &&
                !this.isSquareAttacked(row, 2, enemy)) {
              moves.push({ fr: row, fc: 4, tr: row, tc: 2, promo: null });
            }
          }
        } else {
          const dirs = kind === "B" ? [[-1,-1],[-1,1],[1,-1],[1,1]]
                     : kind === "R" ? [[-1,0],[1,0],[0,-1],[0,1]]
                     : [[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]];
          for (const [dr, dc] of dirs) {
            let nr = r + dr, nc = c + dc;
            while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
              const t = this.grid[nr][nc];
              if (t === ".") {
                moves.push({ fr: r, fc: c, tr: nr, tc: nc, promo: null });
              } else {
                if (pieceColor(t) === enemy) moves.push({ fr: r, fc: c, tr: nr, tc: nc, promo: null });
                break;
              }
              nr += dr; nc += dc;
            }
          }
        }
      }
    }
    return moves;
  }

  makeMove(m) {
    const nb = this.clone();
    const g = nb.grid;
    const piece = g[m.fr][m.fc];
    const color = pieceColor(piece);
    const kind = piece.toUpperCase();
    let captured = g[m.tr][m.tc];

    g[m.fr][m.fc] = ".";
    g[m.tr][m.tc] = piece;

    if (kind === "P" && m.fc !== m.tc && captured === ".") {
      g[m.fr][m.tc] = ".";
      captured = "p";
    }

    if (m.promo) {
      g[m.tr][m.tc] = color === "w" ? m.promo.toUpperCase() : m.promo.toLowerCase();
    }

    if (kind === "K" && Math.abs(m.tc - m.fc) === 2) {
      if (m.tc > m.fc) {
        g[m.fr][5] = g[m.fr][7];
        g[m.fr][7] = ".";
      } else {
        g[m.fr][3] = g[m.fr][0];
        g[m.fr][0] = ".";
      }
    }

    let rights = this.castling === "-" ? "" : this.castling;
    if (kind === "K") {
      rights = rights.replace(color === "w" ? /[KQ]/g : /[kq]/g, "");
    }
    const corners = [[7,0,"Q"],[7,7,"K"],[0,0,"q"],[0,7,"k"]];
    for (const [cr, cc, flag] of corners) {
      if ((m.fr === cr && m.fc === cc) || (m.tr === cr && m.tc === cc)) {
        rights = rights.replace(flag, "");
      }
    }
    nb.castling = rights || "-";

    nb.ep = null;
    if (kind === "P" && Math.abs(m.tr - m.fr) === 2) {
      nb.ep = rcToSq((m.fr + m.tr) / 2, m.fc);
    }

    nb.halfmove = (kind === "P" || captured !== ".") ? 0 : this.halfmove + 1;
    if (color === "b") nb.fullmove += 1;
    nb.side = color === "w" ? "b" : "w";
    return nb;
  }

  legalMoves() {
    const color = this.side;
    const enemy = color === "w" ? "b" : "w";
    const legal = [];
    for (const m of this.pseudoLegalMoves()) {
      const nb = this.makeMove(m);
      const k = nb.findKing(color);
      if (!k || !nb.isSquareAttacked(k[0], k[1], enemy)) {
        legal.push(m);
      }
    }
    return legal;
  }

  isEndgame() {
    let wQ = 0, bQ = 0, wRM = 0, bRM = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = this.grid[r][c];
        if (p === "Q") wQ++;
        else if (p === "q") bQ++;
        else if (p === "R" || p === "N" || p === "B") wRM++;
        else if (p === "r" || p === "n" || p === "b") bRM++;
      }
    }
    return (wQ === 0 || wRM <= 1) && (bQ === 0 || bRM <= 1);
  }

  evaluate() {
    const endgame = this.isEndgame();
    const kingTbl = endgame ? PST_KING_END : PST_KING_MID;
    let score = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = this.grid[r][c];
        if (p === ".") continue;
        const kind = p.toUpperCase();
        const tbl = kind === "K" ? kingTbl : PST_MAP[kind];
        if (p === kind) {
          score += PIECE_VALUES[kind] + tbl[r * 8 + c];
        } else {
          score -= PIECE_VALUES[kind] + tbl[(7 - r) * 8 + c];
        }
      }
    }
    return this.side === "w" ? score : -score;
  }
}

function moveToStr(m) {
  return rcToSq(m.fr, m.fc) + rcToSq(m.tr, m.tc) + (m.promo || "");
}

function isCaptureMove(board, m) {
  if (board.grid[m.tr][m.tc] !== ".") return true;
  return board.grid[m.fr][m.fc].toUpperCase() === "P" && m.fc !== m.tc;
}

function scoreClientMove(board, m, ttMoveStr) {
  if (ttMoveStr && moveToStr(m) === ttMoveStr) return 1000000;
  let s = 0;
  if (isCaptureMove(board, m)) {
    const victim = board.grid[m.tr][m.tc];
    const vVal = victim !== "." ? PIECE_VALUES[victim.toUpperCase()] : 100;
    const aVal = PIECE_VALUES[board.grid[m.fr][m.fc].toUpperCase()];
    s += 10000 + 10 * vVal - aVal; // MVV-LVA
  }
  if (m.promo) s += PIECE_VALUES[m.promo.toUpperCase()] + 500;
  return s;
}

function orderClientMoves(board, moves, ttMoveStr = null) {
  return moves.sort((a, b) => scoreClientMove(board, b, ttMoveStr) - scoreClientMove(board, a, ttMoveStr));
}

const CLIENT_TT = new Map();
const EXACT = 0, LOWER = 1, UPPER = 2;

function clientQuiescence(board, alpha, beta, ply, stats) {
  stats.nodes++;
  if ((stats.nodes & 1023) === 0 && performance.now() > stats.deadline) {
    throw "TIME_UP";
  }

  const standPat = board.evaluate();
  if (standPat >= beta) return standPat;
  if (standPat > alpha) alpha = standPat;

  const color = board.side;
  const enemy = color === "w" ? "b" : "w";
  const candidates = orderClientMoves(
    board,
    board.pseudoLegalMoves().filter((m) => isCaptureMove(board, m) || m.promo === "q")
  );

  for (const m of candidates) {
    const nb = board.makeMove(m);
    const k = nb.findKing(color);
    if (k && nb.isSquareAttacked(k[0], k[1], enemy)) continue;
    const score = -clientQuiescence(nb, -beta, -alpha, ply + 1, stats);
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function clientNegamax(board, depth, alpha, beta, ply, stats) {
  if (depth <= 0) {
    return clientQuiescence(board, alpha, beta, ply, stats);
  }
  stats.nodes++;
  if ((stats.nodes & 1023) === 0 && performance.now() > stats.deadline) {
    throw "TIME_UP";
  }

  const alphaOrig = alpha;
  const key = board.positionKey();
  let ttMoveStr = null;
  const entry = CLIENT_TT.get(key);
  if (entry) {
    ttMoveStr = entry.moveStr;
    if (entry.depth >= depth) {
      let eScore = entry.score;
      if (eScore > MATE_SCORE - 1000) eScore -= ply;
      else if (eScore < -MATE_SCORE + 1000) eScore += ply;

      if (entry.flag === EXACT) return eScore;
      if (entry.flag === LOWER) alpha = Math.max(alpha, eScore);
      else beta = Math.min(beta, eScore);
      if (alpha >= beta) return eScore;
    }
  }

  const color = board.side;
  const enemy = color === "w" ? "b" : "w";
  const moves = orderClientMoves(board, board.pseudoLegalMoves(), ttMoveStr);
  let best = -999999;
  let bestMove = null;
  let legalCount = 0;

  for (const m of moves) {
    const nb = board.makeMove(m);
    const k = nb.findKing(color);
    if (k && nb.isSquareAttacked(k[0], k[1], enemy)) continue;
    legalCount++;

    const score = -clientNegamax(nb, depth - 1, -beta, -alpha, ply + 1, stats);
    if (score > best) {
      best = score;
      bestMove = m;
    }
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }

  if (legalCount === 0) {
    return board.inCheck() ? -MATE_SCORE + ply : 0;
  }

  const flag = best <= alphaOrig ? UPPER : (best >= beta ? LOWER : EXACT);
  let storeScore = best;
  if (storeScore > MATE_SCORE - 1000) storeScore += ply;
  else if (storeScore < -MATE_SCORE + 1000) storeScore -= ply;

  if (CLIENT_TT.size > 120000) CLIENT_TT.clear();
  if (!entry || depth >= entry.depth) {
    CLIENT_TT.set(key, {
      depth,
      flag,
      score: storeScore,
      moveStr: flag !== UPPER && bestMove ? moveToStr(bestMove) : null
    });
  }
  return best;
}

function getClientPV(board, maxPlies = 6) {
  const pv = [];
  let curr = board.clone();
  const seen = new Set();
  for (let i = 0; i < maxPlies; i++) {
    const key = curr.positionKey();
    if (seen.has(key)) break;
    seen.add(key);
    const entry = CLIENT_TT.get(key);
    if (!entry || !entry.moveStr) break;
    const match = curr.legalMoves().find((m) => moveToStr(m) === entry.moveStr);
    if (!match) break;
    pv.push(entry.moveStr);
    curr = curr.makeMove(match);
  }
  return pv;
}

function clientSearchBestMove(fen, maxDepth = 6, timeLimitMs = 1100) {
  const board = new ClientBoard(fen);
  const legal = board.legalMoves();
  if (legal.length === 0) return null;

  const start = performance.now();
  const stats = { nodes: 0, deadline: start + timeLimitMs };

  let bestMove = legal[0];
  let bestScore = 0;
  let reachedDepth = 0;

  for (let depth = 1; depth <= maxDepth; depth++) {
    if (depth > 1 && performance.now() - start > timeLimitMs * 0.45) break;
    try {
      const ordered = orderClientMoves(board, legal.slice(), moveToStr(bestMove));
      let curBest = ordered[0];
      let curAlpha = -999999;
      for (const m of ordered) {
        const nb = board.makeMove(m);
        const score = -clientNegamax(nb, depth - 1, -999999, -curAlpha, 1, stats);
        if (score > curAlpha) {
          curAlpha = score;
          curBest = m;
        }
      }
      bestMove = curBest;
      bestScore = curAlpha;
      reachedDepth = depth;
      if (Math.abs(bestScore) > MATE_SCORE - 100) break;
    } catch (e) {
      if (e === "TIME_UP") break;
      throw e;
    }
  }

  const elapsed = Math.max(0.001, (performance.now() - start) / 1000);
  const whiteScore = board.side === "w" ? bestScore : -bestScore;
  let evalObj;
  if (Math.abs(bestScore) > MATE_SCORE - 1000) {
    const mateIn = Math.max(1, Math.ceil((MATE_SCORE - Math.abs(bestScore)) / 2));
    const winner = whiteScore > 0 ? "White" : "Black";
    evalObj = {
      type: "mate",
      score: bestScore,
      white_score: whiteScore,
      text: whiteScore > 0 ? `M${mateIn}` : `-M${mateIn}`,
      desc: `Mate in ${mateIn} (${winner})`
    };
  } else {
    const num = whiteScore / 100;
    evalObj = {
      type: "cp",
      score: bestScore,
      white_score: whiteScore,
      text: (num >= 0 ? "+" : "") + num.toFixed(2),
      desc: (num >= 0 ? "+" : "") + num.toFixed(2)
    };
  }

  const pv = getClientPV(board, 6);
  if (pv.length === 0) pv.push(moveToStr(bestMove));

  return {
    best_move: moveToStr(bestMove),
    score: bestScore,
    eval: evalObj,
    depth: reachedDepth,
    max_depth: maxDepth,
    nodes: stats.nodes,
    time_sec: Number(elapsed.toFixed(3)),
    nps: Math.round(stats.nodes / elapsed),
    pv,
    side_to_move: board.side
  };
}

function clientSearchMultiPV(fen, maxDepth = 4, timeLimitMs = 900, numLines = 3) {
  const board = new ClientBoard(fen);
  const legal = board.legalMoves();
  if (legal.length === 0) return [];

  const start = performance.now();
  const stats = { nodes: 0, deadline: start + timeLimitMs };
  const depth = Math.min(maxDepth, 4);
  const results = [];

  for (const m of orderClientMoves(board, legal.slice())) {
    if (performance.now() > stats.deadline && results.length >= 1) break;
    try {
      const nb = board.makeMove(m);
      const score = -clientNegamax(nb, depth - 1, -999999, 999999, 1, stats);
      const whiteScore = board.side === "w" ? score : -score;
      let evalText;
      if (Math.abs(score) > MATE_SCORE - 1000) {
        const mateIn = Math.max(1, Math.ceil((MATE_SCORE - Math.abs(score)) / 2));
        evalText = whiteScore > 0 ? `M${mateIn}` : `-M${mateIn}`;
      } else {
        const num = whiteScore / 100;
        evalText = (num >= 0 ? "+" : "") + num.toFixed(2);
      }
      const pv = [moveToStr(m), ...getClientPV(nb, 4)];
      results.push({ move: moveToStr(m), score, white_score: whiteScore, evalText, pv });
    } catch (e) {
      if (e === "TIME_UP") break;
      throw e;
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, numLines);
}
