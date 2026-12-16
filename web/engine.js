// engine.js - Self-contained client-side Chess Rules + Alpha-Beta Engine
// Used automatically when deployed statically (e.g. Vercel) without server.py

const CLIENT_START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const PIECE_VALUES = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0 };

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

const PST_KING = [
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -20,-30,-30,-40,-40,-30,-30,-20,
  -10,-20,-20,-20,-20,-20,-20,-10,
   20, 20,  0,  0,  0,  0, 20, 20,
   20, 30, 10,  0,  0, 10, 30, 20
];

const PST_MAP = { P: PST_PAWN, N: PST_KNIGHT, B: PST_BISHOP, R: PST_ROOK, Q: PST_QUEEN, K: PST_KING };

function sqToRC(sq) {
  return [8 - parseInt(sq[1], 10), sq.charCodeAt(0) - 97];
}

function rcToSq(r, c) {
  return "abcdefgh"[c] + (8 - r);
}

function isWhitePiece(p) {
  return p !== "." && p === p.toUpperCase();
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

    const bDirs = [[-1,-1],[-1,1],[1,-1],[1,1]];
    for (const [dr, dc] of bDirs) {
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

    const rDirs = [[-1,0],[1,0],[0,-1],[0,1]];
    for (const [dr, dc] of rDirs) {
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
          // Castling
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

    // En passant
    if (kind === "P" && m.fc !== m.tc && captured === ".") {
      g[m.fr][m.tc] = ".";
      captured = "p";
    }

    // Promotion
    if (m.promo) {
      g[m.tr][m.tc] = color === "w" ? m.promo.toUpperCase() : m.promo.toLowerCase();
    }

    // Castling rook move
    if (kind === "K" && Math.abs(m.tc - m.fc) === 2) {
      if (m.tc > m.fc) {
        g[m.fr][5] = g[m.fr][7];
        g[m.fr][7] = ".";
      } else {
        g[m.fr][3] = g[m.fr][0];
        g[m.fr][0] = ".";
      }
    }

    // Castling rights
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

    // En passant square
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

  evaluate() {
    let score = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = this.grid[r][c];
        if (p === ".") continue;
        const kind = p.toUpperCase();
        const tbl = PST_MAP[kind];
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

function orderClientMoves(board, moves) {
  return moves.sort((a, b) => {
    const capA = board.grid[a.tr][a.tc] !== "." ? PIECE_VALUES[board.grid[a.tr][a.tc].toUpperCase()] : 0;
    const capB = board.grid[b.tr][b.tc] !== "." ? PIECE_VALUES[board.grid[b.tr][b.tc].toUpperCase()] : 0;
    const proA = a.promo ? 800 : 0;
    const proB = b.promo ? 800 : 0;
    return (capB + proB) - (capA + proA);
  });
}

function clientAlphaBeta(board, depth, alpha, beta, ply, stats) {
  stats.nodes++;
  if (depth <= 0) {
    return board.evaluate();
  }
  const moves = orderClientMoves(board, board.legalMoves());
  if (moves.length === 0) {
    return board.inCheck() ? -100000 + ply : 0;
  }
  let best = -999999;
  for (const m of moves) {
    const nb = board.makeMove(m);
    const score = -clientAlphaBeta(nb, depth - 1, -beta, -alpha, ply + 1, stats);
    if (score > best) best = score;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

function clientSearchBestMove(fen, maxDepth = 3) {
  const board = new ClientBoard(fen);
  const moves = orderClientMoves(board, board.legalMoves());
  if (moves.length === 0) return null;

  // Keep browser responsive: cap client-side JS depth at 3 (or 4 if few pieces)
  const depth = Math.min(maxDepth, 3);
  const start = performance.now();
  const stats = { nodes: 0 };

  let bestMove = moves[0];
  let bestScore = -999999;
  let alpha = -999999;
  const beta = 999999;

  for (const m of moves) {
    const nb = board.makeMove(m);
    const score = -clientAlphaBeta(nb, depth - 1, -beta, -alpha, 1, stats);
    if (score > bestScore) {
      bestScore = score;
      bestMove = m;
    }
    if (score > alpha) alpha = score;
  }

  const elapsed = Math.max(0.001, (performance.now() - start) / 1000);
  const whiteScore = board.side === "w" ? bestScore : -bestScore;
  let evalObj;
  if (Math.abs(bestScore) > 99000) {
    const mateIn = Math.max(1, Math.ceil((100000 - Math.abs(bestScore)) / 2));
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

  return {
    best_move: moveToStr(bestMove),
    score: bestScore,
    eval: evalObj,
    depth,
    max_depth: maxDepth,
    nodes: stats.nodes,
    time_sec: Number(elapsed.toFixed(3)),
    nps: Math.round(stats.nodes / elapsed),
    pv: [moveToStr(bestMove)],
    side_to_move: board.side
  };
}
