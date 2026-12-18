// app.js - Controller for PyChess Studio (Modern Chess Engine Analysis UI)
// Fully wired to the custom Python chess engine backend

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

class ChessApp {
  constructor() {
    this.boardEl = document.getElementById("chessboard");
    this.arrowLine = document.getElementById("engine-arrow-line");

    // Game State
    this.fen = START_FEN;
    this.orientation = "w"; // 'w' or 'b'
    this.mode = "play_white"; // 'play_white', 'play_black', 'analyze'
    this.history = []; // [{ fen, move, san, isCapture, eval }]
    this.historyIndex = 0;
    this.positionCounts = {};
    this.legalMoves = [];
    this.selectedSquare = null;
    this.pendingMove = null;
    this.lastMove = null;
    this.checkSquare = null;
    this.isGameOver = false;

    // Engine settings & telemetry
    this.engineDepth = 6;
    this.engineTime = 2.0;
    this.analysisAbortCtrl = null;
    this.currentAnalysis = null;
    this.isEngineThinking = false;
    this.useLocalEngine = !["localhost", "127.0.0.1"].includes(window.location.hostname);

    // Clocks
    this.playerSeconds = 600;
    this.opponentSeconds = 600;
    this.clockInterval = null;

    this.initDOM();
    this.bindEvents();
    this.loadPosition(START_FEN, true);
    this.startClock();
  }

  initDOM() {
    // Top Snapshot Bar
    this.snapshotEval = document.getElementById("snapshot-eval");
    this.snapshotLead = document.getElementById("snapshot-lead");
    this.snapshotMove = document.getElementById("snapshot-move");
    this.snapshotDepth = document.getElementById("snapshot-depth");
    this.snapshotNodes = document.getElementById("snapshot-nodes");
    this.engineStatusDot = document.getElementById("engine-status-dot");
    this.engineStatusText = document.getElementById("engine-status-text");
    this.headerDepth = document.getElementById("header-depth-indicator");

    // Evaluation Bar
    this.evalBarTrack = document.getElementById("eval-bar-track");
    this.evalBarFill = document.getElementById("eval-bar-fill");
    this.evalBarPill = document.getElementById("eval-bar-pill");

    // Placards & Clocks
    this.playerClock = document.getElementById("player-clock");
    this.opponentClock = document.getElementById("opponent-clock");
    this.playerTurnDot = document.getElementById("player-turn-dot");
    this.playerLabel = document.getElementById("player-color-label");
    this.opponentLabel = document.getElementById("opponent-color-label");

    // Telemetry & Candidates
    this.candBestMove = document.getElementById("cand-best-move");
    this.candBestScore = document.getElementById("cand-best-score");
    this.candPvText = document.getElementById("cand-pv-text");
    this.multiPvList = document.getElementById("multi-pv-list");
    this.evalGraphLine = document.getElementById("eval-graph-line");
    this.evalGraphArea = document.getElementById("eval-graph-area");
    this.accWhiteEl = document.getElementById("acc-white");
    this.accBlackEl = document.getElementById("acc-black");
    this.telemetrySpeed = document.getElementById("telemetry-speed");
    this.telemetryNodes = document.getElementById("telemetry-nodes");
    this.npsLiveBadge = document.getElementById("nps-live-badge");
    this.engineLatencyText = document.getElementById("engine-latency-text");
    this.movesTbody = document.getElementById("moves-tbody");

    // Controls
    this.sliderDepth = document.getElementById("strength-slider");
    this.sliderDepthLabel = document.getElementById("slider-depth-label");
    this.navModePlay = document.getElementById("nav-mode-play");
    this.navModeAnalyze = document.getElementById("nav-mode-analyze");
    this.toggleWhite = document.getElementById("toggle-white");
    this.toggleBlack = document.getElementById("toggle-black");

    // Modals
    this.promoModal = document.getElementById("promo-modal");
    this.fenModal = document.getElementById("fen-modal");
    this.fenInput = document.getElementById("fen-input-text");
    this.pgnModal = document.getElementById("pgn-modal");
    this.pgnTextarea = document.getElementById("pgn-textarea");
    this.setupPanel = document.getElementById("setup-panel");
    this.setupPalette = document.getElementById("setup-palette");
    this.setupBrush = "P";
    this.setupTurn = "w";
  }

  bindEvents() {
    // Mode toggles
    this.navModePlay.addEventListener("click", () => this.setMode("play_white"));
    this.navModeAnalyze.addEventListener("click", () => this.setMode("analyze"));

    this.toggleWhite.addEventListener("click", () => this.setMode("play_white"));
    this.toggleBlack.addEventListener("click", () => this.setMode("play_black"));

    // Sliders
    this.sliderDepth.addEventListener("input", (e) => {
      this.engineDepth = parseInt(e.target.value);
      const labels = {
        1: "Depth 1 (Novice)",
        2: "Depth 2 (Novice)",
        3: "Depth 3 (Casual)",
        4: "Depth 4 (Intermediate)",
        5: "Depth 5 (Club)",
        6: "Depth 6 (Expert)",
        7: "Depth 7 (Master)",
        8: "Depth 8 (Grandmaster)",
        9: "Depth 9 (Engine Max)",
        10: "Depth 10 (Deep Calculation)"
      };
      this.sliderDepthLabel.textContent = labels[this.engineDepth] || `Depth ${this.engineDepth}`;
      this.headerDepth.textContent = `Depth: ${this.engineDepth} ply`;
      this.triggerAnalysis();
    });

    // Under-Board Dock Controls
    document.getElementById("btn-takeback").addEventListener("click", () => this.takeback());
    document.getElementById("btn-suggest").addEventListener("click", () => this.triggerAnalysis(true));
    document.getElementById("btn-flip").addEventListener("click", () => this.flipBoard());
    document.getElementById("btn-new-game").addEventListener("click", () => this.newGame());
    document.getElementById("btn-copy-fen").addEventListener("click", () => this.copyFen());

    // Navigation buttons
    document.getElementById("btn-step-start").addEventListener("click", () => this.goToMove(0));
    document.getElementById("btn-step-prev").addEventListener("click", () => this.goToMove(this.historyIndex - 1));
    document.getElementById("btn-step-next").addEventListener("click", () => this.goToMove(this.historyIndex + 1));
    document.getElementById("btn-step-end").addEventListener("click", () => this.goToMove(this.history.length));

    // Sound toggle
    document.getElementById("btn-sound-toggle").addEventListener("click", () => {
      chessSound.muted = !chessSound.muted;
      const icon = document.querySelector("#btn-sound-toggle span");
      icon.textContent = chessSound.muted ? "volume_off" : "volume_up";
    });

    // FEN Dialog
    document.getElementById("btn-fen-dialog").addEventListener("click", () => this.openFenModal());
    document.getElementById("btn-fen-close-modal").addEventListener("click", () => this.closeFenModal());
    document.getElementById("btn-fen-copy-clip").addEventListener("click", () => {
      navigator.clipboard.writeText(this.fen);
      const btn = document.getElementById("btn-fen-copy-clip");
      const orig = btn.textContent;
      btn.textContent = "Copied!";
      setTimeout(() => (btn.textContent = orig), 1500);
    });
    document.getElementById("btn-fen-load-pos").addEventListener("click", () => {
      const val = this.fenInput.value.trim();
      if (val) {
        this.loadPosition(val, true);
        this.closeFenModal();
      }
    });

    // Setup Position Editor
    document.getElementById("btn-setup-pos").addEventListener("click", () => this.enterSetupMode());
    document.getElementById("btn-setup-clear").addEventListener("click", () => {
      this.fen = `8/8/8/8/8/8/8/8 ${this.setupTurn} - - 0 1`;
      this.renderBoard();
      this.updateSetupEvalBar();
    });
    document.getElementById("btn-setup-start").addEventListener("click", () => {
      this.fen = START_FEN;
      this.renderBoard();
      this.updateSetupEvalBar();
    });
    document.getElementById("btn-setup-turn-w").addEventListener("click", () => this.setSetupTurn("w"));
    document.getElementById("btn-setup-turn-b").addEventListener("click", () => this.setSetupTurn("b"));
    document.getElementById("btn-setup-load").addEventListener("click", () => this.loadSetupPosition());

    // PGN Import / Export Modal
    document.getElementById("btn-import-pgn").addEventListener("click", () => this.openPgnModal());
    document.getElementById("btn-pgn-close").addEventListener("click", () => this.closePgnModal());
    document.getElementById("btn-pgn-copy").addEventListener("click", () => {
      navigator.clipboard.writeText(this.exportPGN());
      const btn = document.getElementById("btn-pgn-copy");
      const orig = btn.textContent;
      btn.textContent = "Copied!";
      setTimeout(() => (btn.textContent = orig), 1500);
    });
    document.getElementById("btn-pgn-load").addEventListener("click", () => {
      const text = this.pgnTextarea.value.trim();
      if (text) {
        this.parseAndLoadPGN(text);
        this.closePgnModal();
      }
    });

    // Promotion Dialog buttons
    document.querySelectorAll(".promo-choice").forEach((btn) => {
      btn.addEventListener("click", () => {
        const piece = btn.dataset.piece;
        this.closePromoModal();
        if (this.pendingMove) {
          this.executeMove(this.pendingMove.frm, this.pendingMove.to, piece);
          this.pendingMove = null;
        }
      });
    });

    // Keyboard shortcuts
    window.addEventListener("keydown", (e) => {
      if (document.activeElement.tagName === "INPUT") return;
      if (e.key === "ArrowLeft") this.goToMove(this.historyIndex - 1);
      if (e.key === "ArrowRight") this.goToMove(this.historyIndex + 1);
      if (e.key === "f") this.flipBoard();
      if (e.key === "u") this.takeback();
    });
  }

  setMode(mode) {
    this.mode = mode;
    if (mode === "play_white") {
      this.orientation = "w";
      this.navModePlay.className = "px-3 py-1 rounded transition-colors bg-surface-container-high text-primary font-semibold text-[13px]";
      this.navModeAnalyze.className = "text-[13px] px-3 py-1 rounded transition-colors text-on-surface-variant hover:text-on-surface font-semibold";
      this.toggleWhite.className = "flex items-center justify-center gap-2 py-1.5 rounded-lg bg-surface-container text-primary font-semibold text-[13px] transition-all shadow-sm";
      this.toggleBlack.className = "flex items-center justify-center gap-2 py-1.5 rounded-lg text-on-surface-variant hover:text-on-surface font-semibold text-[13px] transition-all";
      this.playerLabel.textContent = "White · Grandmaster Session";
      this.opponentLabel.textContent = "Black · Engine";
    } else if (mode === "play_black") {
      this.orientation = "b";
      this.navModePlay.className = "px-3 py-1 rounded transition-colors bg-surface-container-high text-primary font-semibold text-[13px]";
      this.navModeAnalyze.className = "text-[13px] px-3 py-1 rounded transition-colors text-on-surface-variant hover:text-on-surface font-semibold";
      this.toggleWhite.className = "flex items-center justify-center gap-2 py-1.5 rounded-lg text-on-surface-variant hover:text-on-surface font-semibold text-[13px] transition-all";
      this.toggleBlack.className = "flex items-center justify-center gap-2 py-1.5 rounded-lg bg-surface-container text-primary font-semibold text-[13px] transition-all shadow-sm";
      this.playerLabel.textContent = "Black · Grandmaster Session";
      this.opponentLabel.textContent = "White · Engine";
    } else {
      this.navModePlay.className = "text-[13px] px-3 py-1 rounded transition-colors text-on-surface-variant hover:text-on-surface font-semibold";
      this.navModeAnalyze.className = "px-3 py-1 rounded transition-colors bg-surface-container-high text-primary font-semibold text-[13px]";
      this.playerLabel.textContent = "Analysis Board (Both Sides)";
      this.opponentLabel.textContent = "Continuous Evaluation Active";
    }

    this.renderBoard();
    this.triggerAnalysis();
    this.checkEngineTurn();
  }

  flipBoard() {
    this.orientation = this.orientation === "w" ? "b" : "w";
    this.renderBoard();
    this.updateArrow();
  }

  newGame() {
    this.history = [];
    this.historyIndex = 0;
    this.positionCounts = {};
    this.lastMove = null;
    this.playerSeconds = 600;
    this.opponentSeconds = 600;
    this.loadPosition(START_FEN, true);
  }

  takeback() {
    if (this.history.length === 0) return;
    if (this.mode.startsWith("play_")) {
      this.history.pop();
      if (this.history.length > 0) this.history.pop();
    } else {
      this.history.pop();
    }
    const last = this.history[this.history.length - 1];
    this.loadPosition(last ? last.fen : START_FEN, false);
    this.historyIndex = this.history.length;
    this.lastMove = last ? last.move : null;
    this.updateMoveList();
  }

  goToMove(idx) {
    if (idx < 0 || idx > this.history.length) return;
    this.historyIndex = idx;
    const targetFen = idx === 0 ? START_FEN : this.history[idx - 1].fen;
    this.lastMove = idx === 0 ? null : this.history[idx - 1].move;
    this.loadPosition(targetFen, false);
    this.updateMoveList();
  }

  copyFen() {
    navigator.clipboard.writeText(this.fen);
    const btn = document.getElementById("btn-copy-fen");
    btn.classList.add("text-primary");
    setTimeout(() => btn.classList.remove("text-primary"), 1200);
  }

  startClock() {
    if (this.clockInterval) clearInterval(this.clockInterval);
    this.clockInterval = setInterval(() => {
      if (this.isGameOver) return;
      const side = this.fen.split(" ")[1];
      const isPlayerTurn =
        (this.mode === "play_white" && side === "w") ||
        (this.mode === "play_black" && side === "b");

      if (isPlayerTurn) {
        this.playerSeconds = Math.max(0, this.playerSeconds - 1);
        this.playerClock.textContent = this.formatClock(this.playerSeconds);
      } else if (this.mode.startsWith("play_")) {
        this.opponentSeconds = Math.max(0, this.opponentSeconds - 1);
        this.opponentClock.textContent = this.formatClock(this.opponentSeconds);
      }
    }, 1000);
  }

  formatClock(secs) {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }

  async loadPosition(fen, resetHistory = false) {
    this.fen = fen;
    if (resetHistory) {
      this.history = [];
      this.historyIndex = 0;
      this.lastMove = null;
    }

    if (this.useLocalEngine) {
      this._loadPositionLocal(fen);
      return;
    }

    try {
      const res = await fetch("/api/legal_moves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fen })
      });
      if (!res.ok) throw new Error("API unavailable");
      const data = await res.json();
      if (data.error) {
        alert("Invalid FEN: " + data.error);
        return;
      }
      this.legalMoves = data.legal_moves || [];
      this.checkSquare = data.check_square;
      this.isGameOver = data.status !== "ongoing";

      this.updateStatus(data);
      this.renderBoard();
      this.triggerAnalysis();
      this.checkEngineTurn();
    } catch (err) {
      this.useLocalEngine = true;
      this._loadPositionLocal(fen);
    }
  }

  _loadPositionLocal(fen) {
    try {
      const b = new ClientBoard(fen);
      const moves = b.legalMoves();
      const checked = b.inCheck();
      const kingPos = b.findKing(b.side);

      // Track repetition count using first 4 FEN fields (placement, side, castling, ep)
      const posKey = b.getFen().split(" ").slice(0, 4).join(" ");
      this.positionCounts[posKey] = (this.positionCounts[posKey] || 0) + 1;

      let status = "ongoing";
      if (moves.length === 0) {
        status = checked ? "checkmate" : "stalemate";
      } else if (this.positionCounts[posKey] >= 3) {
        status = "threefold_repetition";
      } else if (b.halfmove >= 100) {
        status = "fifty_move_rule";
      }

      const data = {
        fen: b.getFen(),
        side_to_move: b.side,
        legal_moves: moves.map(moveToStr),
        in_check: checked,
        check_square: checked && kingPos ? rcToSq(kingPos[0], kingPos[1]) : null,
        status
      };
      this.legalMoves = data.legal_moves;
      this.checkSquare = data.check_square;
      this.isGameOver = data.status !== "ongoing";
      this.updateStatus(data);
      this.renderBoard();
      this.triggerAnalysis();
      this.checkEngineTurn();
    } catch (e) {
      alert("Invalid FEN: " + e.message);
    }
  }

  updateStatus(data) {
    const side = data.side_to_move === "w" ? "White" : "Black";
    const isPlayerTurn =
      (this.mode === "play_white" && data.side_to_move === "w") ||
      (this.mode === "play_black" && data.side_to_move === "b");

    if (this.playerTurnDot) {
      this.playerTurnDot.style.opacity = isPlayerTurn ? "1" : "0.2";
    }

    if (data.status === "checkmate") {
      const winner = data.side_to_move === "w" ? "Black" : "White";
      this.engineStatusText.textContent = `Checkmate! ${winner} wins`;
      this.engineStatusDot.className = "w-2 h-2 rounded-full bg-red-500";
      chessSound.playGameEnd();
    } else if (data.status === "stalemate") {
      this.engineStatusText.textContent = "Draw by Stalemate";
      this.engineStatusDot.className = "w-2 h-2 rounded-full bg-amber-400";
      chessSound.playGameEnd();
    } else if (data.status === "threefold_repetition") {
      this.engineStatusText.textContent = "Draw by Threefold Repetition";
      this.engineStatusDot.className = "w-2 h-2 rounded-full bg-amber-400";
      chessSound.playGameEnd();
    } else if (data.status === "fifty_move_rule") {
      this.engineStatusText.textContent = "Draw by 50-Move Rule";
      this.engineStatusDot.className = "w-2 h-2 rounded-full bg-amber-400";
      chessSound.playGameEnd();
    } else if (data.in_check) {
      this.engineStatusText.textContent = `Check! (${side})`;
      this.engineStatusDot.className = "w-2 h-2 rounded-full bg-red-500 animate-pulse";
      chessSound.playCheck();
    } else {
      this.engineStatusText.textContent = "Engine Ready";
      this.engineStatusDot.className = "w-2 h-2 rounded-full bg-emerald-400";
    }
  }

  // ---------- Board Grid Rendering ----------

  renderBoard() {
    this.boardEl.innerHTML = "";
    const ranks = this.fen.split(" ")[0].split("/");
    const grid = [];

    for (let r = 0; r < 8; r++) {
      const row = [];
      for (const ch of ranks[r]) {
        if (ch >= "1" && ch <= "8") {
          for (let i = 0; i < parseInt(ch); i++) row.push(".");
        } else {
          row.push(ch);
        }
      }
      grid.push(row);
    }

    const rowOrder = this.orientation === "w" ? [0,1,2,3,4,5,6,7] : [7,6,5,4,3,2,1,0];
    const colOrder = this.orientation === "w" ? [0,1,2,3,4,5,6,7] : [7,6,5,4,3,2,1,0];

    for (const r of rowOrder) {
      for (const c of colOrder) {
        const sqName = "abcdefgh"[c] + (8 - r);
        const isLight = (r + c) % 2 === 0;

        const sqEl = document.createElement("div");
        sqEl.className = `relative flex items-center justify-center select-none transition-colors ${
          isLight ? "bg-[#efe8dd]" : "bg-[#2a303e]"
        }`;
        sqEl.dataset.sq = sqName;

        // Last move highlight (amber tint)
        if (this.lastMove && (this.lastMove.startsWith(sqName) || this.lastMove.slice(2, 4) === sqName)) {
          sqEl.classList.add("!bg-primary/25");
        }

        // Selected square highlight
        if (this.selectedSquare === sqName) {
          sqEl.classList.add("!bg-primary/40");
        }

        // Check highlight
        if (this.checkSquare === sqName) {
          sqEl.classList.add("square-check");
        }

        // Coordinate Labels
        if (this.orientation === "w") {
          if (c === 0) {
            sqEl.innerHTML += `<span class="absolute top-1 left-1.5 font-mono-notation text-[10px] ${
              isLight ? "text-[#2a303e]/40" : "text-[#d4c4b0]/40"
            } font-semibold">${8 - r}</span>`;
          }
          if (r === 7) {
            sqEl.innerHTML += `<span class="absolute bottom-1 right-1.5 font-mono-notation text-[10px] ${
              isLight ? "text-[#2a303e]/40" : "text-[#d4c4b0]/40"
            } font-semibold">${"abcdefgh"[c]}</span>`;
          }
        } else {
          if (c === 7) {
            sqEl.innerHTML += `<span class="absolute top-1 left-1.5 font-mono-notation text-[10px] ${
              isLight ? "text-[#2a303e]/40" : "text-[#d4c4b0]/40"
            } font-semibold">${8 - r}</span>`;
          }
          if (r === 0) {
            sqEl.innerHTML += `<span class="absolute bottom-1 right-1.5 font-mono-notation text-[10px] ${
              isLight ? "text-[#2a303e]/40" : "text-[#d4c4b0]/40"
            } font-semibold">${"abcdefgh"[c]}</span>`;
          }
        }

        // Piece
        const pieceChar = grid[r][c];
        if (pieceChar !== ".") {
          const pieceEl = document.createElement("div");
          pieceEl.className = "piece-img flex items-center justify-center touch-none";
          pieceEl.innerHTML = PIECE_SVGS[pieceChar] || "";
          this.bindPieceDrag(pieceEl, sqName);
          sqEl.appendChild(pieceEl);
        }

        // Move hint dot / capture ring
        if (this.selectedSquare) {
          const matching = this.legalMoves.filter(
            (m) => m.startsWith(this.selectedSquare) && m.slice(2, 4) === sqName
          );
          if (matching.length > 0) {
            const isCapture = pieceChar !== "." || (matching[0].length === 4 && this.isEnPassant(this.selectedSquare, sqName));
            if (isCapture) {
              const ring = document.createElement("div");
              ring.className = "square-hint-ring";
              sqEl.appendChild(ring);
            } else {
              const dot = document.createElement("div");
              dot.className = "square-hint-dot";
              sqEl.appendChild(dot);
            }
          }
        }

        // Event listeners
        sqEl.addEventListener("click", () => this.onSquareClick(sqName));

        this.boardEl.appendChild(sqEl);
      }
    }

    // Flip evaluation bar to match board orientation
    if (this.evalBarTrack) {
      if (this.orientation === "b") {
        this.evalBarTrack.classList.remove("justify-end");
        this.evalBarTrack.classList.add("justify-start");
        this.evalBarFill.classList.remove("rounded-b-full");
        this.evalBarFill.classList.add("rounded-t-full");
      } else {
        this.evalBarTrack.classList.remove("justify-start");
        this.evalBarTrack.classList.add("justify-end");
        this.evalBarFill.classList.remove("rounded-t-full");
        this.evalBarFill.classList.add("rounded-b-full");
      }
    }
    this.updateArrow();
  }

  isEnPassant(from, to) {
    const ep = this.fen.split(" ")[3];
    return ep === to;
  }

  bindPieceDrag(pieceEl, square) {
    pieceEl.addEventListener("pointerdown", (e) => {
      if (this.isGameOver || e.button !== 0) return;
      const side = this.fen.split(" ")[1];
      const isPlayerTurn =
        this.mode === "analyze" ||
        (this.mode === "play_white" && side === "w") ||
        (this.mode === "play_black" && side === "b");
      if (!isPlayerTurn) return;

      // Check if piece belongs to side to move
      const hasMovesFromHere = this.legalMoves.some((m) => m.startsWith(square));
      if (!hasMovesFromHere) return;

      e.preventDefault();
      e.stopPropagation();

      const rect = pieceEl.getBoundingClientRect();
      const startX = e.clientX;
      const startY = e.clientY;
      let isDragging = false;

      // Highlight legal targets immediately
      this.selectedSquare = square;

      const clone = pieceEl.cloneNode(true);
      clone.style.position = "fixed";
      clone.style.width = `${rect.width * 1.1}px`;
      clone.style.height = `${rect.height * 1.1}px`;
      clone.style.left = `${e.clientX - (rect.width * 1.1) / 2}px`;
      clone.style.top = `${e.clientY - (rect.height * 1.1) / 2}px`;
      clone.style.zIndex = "9999";
      clone.style.pointerEvents = "none";
      clone.style.filter = "drop-shadow(0 8px 16px rgba(0,0,0,0.5))";

      const onPointerMove = (ev) => {
        if (!isDragging && (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 4)) {
          isDragging = true;
          pieceEl.style.opacity = "0.25";
          document.body.appendChild(clone);
        }
        if (isDragging) {
          clone.style.left = `${ev.clientX - (rect.width * 1.1) / 2}px`;
          clone.style.top = `${ev.clientY - (rect.height * 1.1) / 2}px`;
        }
      };

      const onPointerUp = (ev) => {
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        if (clone.parentNode) clone.parentNode.removeChild(clone);
        pieceEl.style.opacity = "1";

        if (isDragging) {
          const boardRect = this.boardEl.getBoundingClientRect();
          const relX = ev.clientX - boardRect.left;
          const relY = ev.clientY - boardRect.top;
          if (relX >= 0 && relX < boardRect.width && relY >= 0 && relY < boardRect.height) {
            const colIdx = Math.floor((relX / boardRect.width) * 8);
            const rowIdx = Math.floor((relY / boardRect.height) * 8);
            const r = this.orientation === "w" ? rowIdx : 7 - rowIdx;
            const c = this.orientation === "w" ? colIdx : 7 - colIdx;
            const targetSq = "abcdefgh"[c] + (8 - r);
            if (targetSq !== square) {
              this.handleMoveAttempt(square, targetSq);
              return;
            }
          }
          this.renderBoard();
        } else {
          // Was a click, not a drag: toggle/select square
          this.renderBoard();
        }
      };

      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
    });
  }

  onSquareClick(sq) {
    if (this.mode === "setup") {
      this.applySetupBrush(sq);
      return;
    }
    if (this.isGameOver) return;
    const side = this.fen.split(" ")[1];

    if (this.selectedSquare) {
      if (this.selectedSquare === sq) {
        this.selectedSquare = null;
        this.renderBoard();
        return;
      }

      const match = this.legalMoves.filter(
        (m) => m.startsWith(this.selectedSquare) && m.slice(2, 4) === sq
      );
      if (match.length > 0) {
        this.handleMoveAttempt(this.selectedSquare, sq);
        return;
      }
    }

    // Select piece
    const ranks = this.fen.split(" ")[0].split("/");
    const col = sq.charCodeAt(0) - 97;
    const row = 8 - parseInt(sq[1]);
    let count = 0;
    let clickedPiece = ".";
    for (const ch of ranks[row]) {
      if (ch >= "1" && ch <= "8") {
        count += parseInt(ch);
        if (count > col) break;
      } else {
        if (count === col) {
          clickedPiece = ch;
          break;
        }
        count++;
      }
    }

    const isWhite = clickedPiece === clickedPiece.toUpperCase() && clickedPiece !== ".";
    const isMover = (side === "w" && isWhite) || (side === "b" && !isWhite && clickedPiece !== ".");

    if (isMover) {
      this.selectedSquare = sq;
    } else {
      this.selectedSquare = null;
    }
    this.renderBoard();
  }

  handleMoveAttempt(from, to) {
    const matching = this.legalMoves.filter((m) => m.startsWith(from) && m.slice(2, 4) === to);
    if (matching.length === 0) {
      this.selectedSquare = null;
      this.renderBoard();
      return;
    }

    if (matching.some((m) => m.length === 5)) {
      this.pendingMove = { frm: from, to: to };
      this.openPromoModal(this.fen.split(" ")[1]);
      return;
    }

    this.executeMove(from, to);
  }

  async executeMove(from, to, promo = null) {
    const moveStr = from + to + (promo || "");
    this.selectedSquare = null;

    if (this.useLocalEngine) {
      this._executeMoveLocal(from, to, promo);
      return;
    }

    try {
      const res = await fetch("/api/make_move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fen: this.fen, move: moveStr })
      });
      if (!res.ok) throw new Error("API unavailable");
      const data = await res.json();
      if (data.error) {
        console.error(data.error);
        return;
      }

      if (data.is_capture) {
        chessSound.playCapture();
      } else {
        chessSound.playMove();
      }

      this.lastMove = moveStr;
      this.history.push({
        fen: data.new_fen,
        move: moveStr,
        isCapture: data.is_capture
      });
      this.historyIndex = this.history.length;

      this.loadPosition(data.new_fen, false);
      this.updateMoveList();
    } catch (err) {
      this.useLocalEngine = true;
      this._executeMoveLocal(from, to, promo);
    }
  }

  _executeMoveLocal(from, to, promo = null) {
    const moveStr = from + to + (promo || "");
    const b = new ClientBoard(this.fen);
    const match = b.legalMoves().find((m) => moveToStr(m) === moveStr || (moveStr.length === 4 && moveToStr(m) === moveStr + "q"));
    if (!match) return;
    const isCapture = b.grid[match.tr][match.tc] !== "." || (b.grid[match.fr][match.fc].toUpperCase() === "P" && match.fc !== match.tc);
    const nb = b.makeMove(match);
    const newFen = nb.getFen();

    if (isCapture) chessSound.playCapture();
    else chessSound.playMove();

    // Classify move quality based on centipawn loss vs previous eval
    let badge = "";
    let cpLoss = 0;
    if (this.currentAnalysis && this.currentAnalysis.eval) {
      const prevWhiteCp = this.currentAnalysis.eval.white_score || 0;
      const newEval = new ClientBoard(newFen).evaluate();
      const moverWasWhite = b.side === "w";
      const newWhiteCp = moverWasWhite ? -newEval : newEval;
      cpLoss = moverWasWhite ? (prevWhiteCp - newWhiteCp) : (newWhiteCp - prevWhiteCp);
      if (moveToStr(match) === this.currentAnalysis.best_move) {
        badge = "★";
      } else if (cpLoss <= 25) {
        badge = "✓";
      } else if (cpLoss <= 80) {
        badge = "?!";
      } else if (cpLoss <= 200) {
        badge = "?";
      } else {
        badge = "??";
      }
    }

    this.lastMove = moveToStr(match);
    this.history.push({
      fen: newFen,
      move: this.lastMove,
      isCapture,
      badge,
      cpLoss: Math.max(0, cpLoss),
      whiteCp: (b.side === "w" ? -1 : 1) * new ClientBoard(newFen).evaluate()
    });
    this.historyIndex = this.history.length;
    this.loadPosition(newFen, false);
    this.updateMoveList();
    this.updateEvalGraphAndAccuracy();
  }

  async checkEngineTurn() {
    if (this.isGameOver) return;
    const side = this.fen.split(" ")[1];
    const isBotTurn =
      (this.mode === "play_white" && side === "b") ||
      (this.mode === "play_black" && side === "w");

    if (!isBotTurn) return;

    this.isEngineThinking = true;
    this.engineStatusDot.className = "w-2 h-2 rounded-full bg-primary animate-pulse";
    this.engineStatusText.textContent = "Engine is thinking...";

    if (this.useLocalEngine) {
      setTimeout(() => {
        const res = clientSearchBestMove(this.fen, this.engineDepth);
        if (res && res.best_move) {
          const b = new ClientBoard(this.fen);
          const match = b.legalMoves().find((m) => moveToStr(m) === res.best_move);
          if (match) {
            const nb = b.makeMove(match);
            this.lastMove = res.best_move;
            this.history.push({ fen: nb.getFen(), move: res.best_move });
            this.historyIndex = this.history.length;
            chessSound.playMove();
            this.loadPosition(nb.getFen(), false);
            this.updateMoveList();
          }
        }
        this.isEngineThinking = false;
      }, 60);
      return;
    }

    try {
      const res = await fetch("/api/engine_move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fen: this.fen,
          depth: this.engineDepth,
          time_limit: this.engineTime
        })
      });
      const data = await res.json();
      if (data.move) {
        this.lastMove = data.move;
        this.history.push({
          fen: data.new_fen,
          move: data.move
        });
        this.historyIndex = this.history.length;
        chessSound.playMove();
        this.loadPosition(data.new_fen, false);
        this.updateMoveList();
      }
    } catch (err) {
      console.error("Engine move error", err);
    } finally {
      this.isEngineThinking = false;
    }
  }

  // ---------- Engine Analysis & Arrow ----------

  async triggerAnalysis(forceHint = false) {
    if (this.mode !== "analyze" && !forceHint) {
      this.currentAnalysis = null;
      this.updateArrow();
      if (this.snapshotMove) this.snapshotMove.textContent = "-";
      if (this.candBestMove) this.candBestMove.textContent = "-";
      if (this.candPvText) this.candPvText.textContent = "Hidden while playing vs Engine";
      this.engineStatusDot.className = "w-2 h-2 rounded-full bg-emerald-400";
      return;
    }

    if (this.analysisAbortCtrl) {
      this.analysisAbortCtrl.abort();
    }
    this.analysisAbortCtrl = new AbortController();

    this.engineStatusDot.className = "w-2 h-2 rounded-full bg-primary animate-pulse";

    if (this.useLocalEngine) {
      setTimeout(() => {
        if (this.isGameOver) {
          this.currentAnalysis = null;
          this.updateArrow();
          this.engineStatusDot.className = "w-2 h-2 rounded-full bg-emerald-400";
          return;
        }
        const data = clientSearchBestMove(this.fen, this.engineDepth, 1100);
        if (data) {
          this.currentAnalysis = data;
          this.updateAnalysisUI(data);
          this.updateArrow();
          this.renderMultiPV();
        }
        this.engineStatusDot.className = "w-2 h-2 rounded-full bg-emerald-400";
      }, 20);
      return;
    }

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fen: this.fen,
          depth: this.engineDepth,
          time_limit: this.engineTime
        }),
        signal: this.analysisAbortCtrl.signal
      });
      const data = await res.json();
      if (data.cancelled) return;

      this.currentAnalysis = data;
      this.updateAnalysisUI(data);
      this.updateArrow();

      this.engineStatusDot.className = "w-2 h-2 rounded-full bg-emerald-400";
    } catch (err) {
      if (err.name !== "AbortError") console.error("Analysis error", err);
    }
  }

  updateAnalysisUI(data) {
    if (!data.eval) return;

    const evalObj = data.eval;
    const scoreText = evalObj.text;

    // Snapshot Bar
    this.snapshotEval.textContent = scoreText;
    if (evalObj.white_score > 50) {
      this.snapshotLead.textContent = "White leads";
    } else if (evalObj.white_score < -50) {
      this.snapshotLead.textContent = "Black leads";
    } else {
      this.snapshotLead.textContent = "Equal Position";
    }

    if (data.best_move) {
      this.snapshotMove.textContent = `1. ${data.best_move.slice(0,2)}–${data.best_move.slice(2,4)}`;
    }
    this.snapshotDepth.textContent = `Best Move · Depth ${data.depth}`;
    this.snapshotNodes.textContent = `${(data.nodes || 0).toLocaleString()} nodes`;

    // Eval Bar (Height calculation)
    let pct = 50;
    if (evalObj.type === "mate") {
      pct = evalObj.white_score > 0 ? 100 : 0;
    } else {
      const cp = evalObj.white_score;
      pct = 50 + (cp / (Math.abs(cp) + 400)) * 50;
      pct = Math.max(4, Math.min(96, pct));
    }
    this.evalBarFill.style.height = `${pct}%`;
    this.evalBarPill.textContent = scoreText;

    // Candidate Lines Card
    if (data.best_move) {
      this.candBestMove.textContent = `1. ${data.best_move.slice(0,2)}–${data.best_move.slice(2,4)}`;
    }
    this.candBestScore.textContent = scoreText;
    if (data.pv && data.pv.length > 0) {
      this.candPvText.textContent = data.pv.join(" ");
    }

    // Telemetry Card
    this.telemetrySpeed.textContent = `${Math.round((data.nps || 0) / 1000)}k nps`;
    this.telemetryNodes.textContent = (data.nodes || 0).toLocaleString();
    this.npsLiveBadge.textContent = `${(data.nodes || 0).toLocaleString()} nodes · ${data.time_sec}s`;
    this.engineLatencyText.textContent = `Search time: ${data.time_sec}s · Zero errors`;
  }

  updateArrow() {
    if (!this.currentAnalysis || !this.currentAnalysis.best_move) {
      this.arrowLine.setAttribute("opacity", "0");
      return;
    }

    const move = this.currentAnalysis.best_move;
    const fromSq = move.slice(0, 2);
    const toSq = move.slice(2, 4);

    const fromCoords = this.squareToPixel(fromSq);
    const toCoords = this.squareToPixel(toSq);

    this.arrowLine.setAttribute("x1", fromCoords.x);
    this.arrowLine.setAttribute("y1", fromCoords.y);
    this.arrowLine.setAttribute("x2", toCoords.x);
    this.arrowLine.setAttribute("y2", toCoords.y);
    this.arrowLine.setAttribute("opacity", "1");
  }

  squareToPixel(sq) {
    const col = sq.charCodeAt(0) - 97;
    const row = 8 - parseInt(sq[1]);
    const sqSize = 560 / 8; // 70px

    const r = this.orientation === "w" ? row : 7 - row;
    const c = this.orientation === "w" ? col : 7 - col;

    return {
      x: c * sqSize + sqSize / 2,
      y: r * sqSize + sqSize / 2
    };
  }

  renderMultiPV() {
    if (!this.multiPvList) return;
    const lines = clientSearchMultiPV(this.fen, Math.min(this.engineDepth, 4), 500, 3);
    this.multiPvList.innerHTML = "";
    lines.slice(1).forEach((line, idx) => {
      const div = document.createElement("div");
      div.className = "p-2 rounded-xl bg-surface-container-lowest/70 flex items-center justify-between text-[12px] font-mono-notation border border-[#2d3139]/30";
      div.innerHTML = `
        <div class="flex items-center gap-2 truncate">
          <span class="text-[10px] text-on-surface-variant bg-surface-container-high px-1.5 py-0.5 rounded">#${idx + 2}</span>
          <span class="text-on-surface font-semibold">${line.move}</span>
          <span class="text-on-surface-variant truncate">${line.pv.slice(1).join(" ")}</span>
        </div>
        <span class="text-secondary-fixed-dim font-semibold">${line.evalText}</span>
      `;
      this.multiPvList.appendChild(div);
    });
  }

  updateEvalGraphAndAccuracy() {
    if (!this.evalGraphLine || !this.evalGraphArea) return;
    const n = this.history.length;
    if (n === 0) {
      this.evalGraphLine.setAttribute("points", "0,28 300,28");
      this.evalGraphArea.setAttribute("d", "M 0 28 L 300 28 Z");
      if (this.accWhiteEl) this.accWhiteEl.textContent = "W: 100%";
      if (this.accBlackEl) this.accBlackEl.textContent = "B: 100%";
      return;
    }

    const pts = ["0,28"];
    let wLoss = 0, wCount = 0, bLoss = 0, bCount = 0;
    this.history.forEach((h, i) => {
      const x = ((i + 1) / n) * 300;
      const cp = Math.max(-800, Math.min(800, h.whiteCp || 0));
      const y = 28 - (cp / 800) * 24;
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
      if (i % 2 === 0) {
        wLoss += h.cpLoss || 0;
        wCount++;
      } else {
        bLoss += h.cpLoss || 0;
        bCount++;
      }
    });

    this.evalGraphLine.setAttribute("points", pts.join(" "));
    this.evalGraphArea.setAttribute("d", `M 0 28 L ${pts.join(" L ")} L 300 28 Z`);

    const calcAcc = (avgLoss) => Math.max(10, Math.min(100, Math.round(100 * Math.exp(-0.0035 * avgLoss))));
    if (this.accWhiteEl) this.accWhiteEl.textContent = `W: ${wCount ? calcAcc(wLoss / wCount) : 100}%`;
    if (this.accBlackEl) this.accBlackEl.textContent = `B: ${bCount ? calcAcc(bLoss / bCount) : 100}%`;
  }

  // ---------- Move Table ----------

  updateMoveList() {
    this.movesTbody.innerHTML = "";
    const badgeColor = (b) => {
      if (b === "★") return "text-emerald-400";
      if (b === "?!") return "text-amber-400";
      if (b === "?") return "text-orange-400";
      if (b === "??") return "text-red-400";
      return "text-on-surface-variant";
    };

    for (let i = 0; i < this.history.length; i += 2) {
      const moveNum = Math.floor(i / 2) + 1;
      const whiteMove = this.history[i];
      const blackMove = this.history[i + 1];

      const tr = document.createElement("tr");
      tr.className = "border-b border-[#2d3139]/20 hover:bg-surface-container-high/40 transition-colors";

      const wBadge = whiteMove.badge ? `<span class="ml-1 text-[10px] ${badgeColor(whiteMove.badge)}">${whiteMove.badge}</span>` : "";
      const bBadge = blackMove && blackMove.badge ? `<span class="ml-1 text-[10px] ${badgeColor(blackMove.badge)}">${blackMove.badge}</span>` : "";

      tr.innerHTML = `
        <td class="py-1 px-2 text-on-surface-variant font-semibold w-10">${moveNum}.</td>
        <td class="py-1 px-2 cursor-pointer hover:text-primary ${this.historyIndex === i + 1 ? "text-primary font-bold" : "text-on-surface"}" data-step="${i + 1}">
          ${whiteMove.move}${wBadge}
        </td>
        <td class="py-1 px-2 cursor-pointer hover:text-primary ${blackMove && this.historyIndex === i + 2 ? "text-primary font-bold" : "text-on-surface"}" data-step="${i + 2}">
          ${blackMove ? blackMove.move + bBadge : ""}
        </td>
      `;

      tr.querySelectorAll("td[data-step]").forEach((td) => {
        td.addEventListener("click", () => {
          const step = parseInt(td.dataset.step);
          if (!isNaN(step)) this.goToMove(step);
        });
      });

      this.movesTbody.appendChild(tr);
    }

    const logContainer = document.getElementById("moves-log-container");
    if (logContainer && this.historyIndex <= 2) logContainer.scrollTop = 0;
  }

  // ---------- Modals ----------

  openPromoModal(color) {
    const choices = this.promoModal.querySelectorAll(".promo-choice");
    choices.forEach((btn) => {
      const pieceKey = color === "w" ? btn.dataset.piece.toUpperCase() : btn.dataset.piece.toLowerCase();
      btn.innerHTML = PIECE_SVGS[pieceKey] || "";
    });
    this.promoModal.classList.remove("hidden");
    this.promoModal.classList.add("flex");
  }

  closePromoModal() {
    this.promoModal.classList.add("hidden");
    this.promoModal.classList.remove("flex");
  }

  enterSetupMode() {
    this.mode = "setup";
    this.selectedSquare = null;
    this.legalMoves = [];
    this.isGameOver = false;
    if (this.setupPanel) {
      this.setupPanel.classList.remove("hidden");
      this.setupPanel.classList.add("flex");
    }
    this.renderSetupPalette();
    this.renderBoard();
    this.updateSetupEvalBar();
    this.engineStatusText.textContent = "Setup Mode: Click squares to place pieces";
  }

  setSetupTurn(turn) {
    this.setupTurn = turn;
    const btnW = document.getElementById("btn-setup-turn-w");
    const btnB = document.getElementById("btn-setup-turn-b");
    if (turn === "w") {
      btnW.className = "px-2.5 py-1 rounded bg-surface-container text-primary text-[11px] font-bold";
      btnB.className = "px-2.5 py-1 rounded text-on-surface-variant text-[11px] font-semibold";
    } else {
      btnW.className = "px-2.5 py-1 rounded text-on-surface-variant text-[11px] font-semibold";
      btnB.className = "px-2.5 py-1 rounded bg-surface-container text-primary text-[11px] font-bold";
    }
    const parts = this.fen.split(" ");
    parts[1] = turn;
    this.fen = parts.join(" ");
    this.updateSetupEvalBar();
  }

  renderSetupPalette() {
    if (!this.setupPalette) return;
    const items = ["K", "Q", "R", "B", "N", "P", ".", "k", "q", "r", "b", "n", "p", "."];
    this.setupPalette.innerHTML = "";
    items.forEach((p, idx) => {
      if (idx === 13) return; // only need 1 eraser
      const btn = document.createElement("button");
      btn.type = "button";
      const active = this.setupBrush === p;
      btn.className = `h-10 rounded-lg flex items-center justify-center border transition-all ${
        active ? "bg-primary/20 border-primary" : "bg-surface-container border-[#2d3139]/40 hover:bg-surface-container-high"
      }`;
      if (p === ".") {
        btn.innerHTML = `<span class="text-[14px] font-bold text-red-400">✕</span>`;
        btn.title = "Eraser (Remove Piece)";
      } else {
        btn.innerHTML = `<div class="w-7 h-7">${PIECE_SVGS[p]}</div>`;
        btn.title = `Place ${p}`;
      }
      btn.addEventListener("click", () => {
        this.setupBrush = p;
        this.renderSetupPalette();
      });
      this.setupPalette.appendChild(btn);
    });
  }

  applySetupBrush(sq) {
    const ranks = this.fen.split(" ")[0].split("/");
    const grid = [];
    for (let r = 0; r < 8; r++) {
      const row = [];
      for (const ch of ranks[r]) {
        if (ch >= "1" && ch <= "8") {
          for (let i = 0; i < parseInt(ch, 10); i++) row.push(".");
        } else {
          row.push(ch);
        }
      }
      grid.push(row);
    }
    const [r, c] = sqToRC(sq);
    grid[r][c] = this.setupBrush;
    const newRanks = grid.map((row) => {
      let s = "", empty = 0;
      for (const ch of row) {
        if (ch === ".") empty++;
        else { if (empty) { s += empty; empty = 0; } s += ch; }
      }
      if (empty) s += empty;
      return s;
    });
    this.fen = `${newRanks.join("/")} ${this.setupTurn} - - 0 1`;
    this.renderBoard();
    this.updateSetupEvalBar();
  }

  updateSetupEvalBar() {
    try {
      const b = new ClientBoard(this.fen);
      const raw = b.evaluate();
      const whiteCp = b.side === "w" ? raw : -raw;
      const pct = Math.max(4, Math.min(96, 50 + (whiteCp / (Math.abs(whiteCp) + 400)) * 50));
      if (this.evalBarFill) this.evalBarFill.style.height = `${pct}%`;
      const txt = (whiteCp >= 0 ? "+" : "") + (whiteCp / 100).toFixed(2);
      if (this.evalBarPill) this.evalBarPill.textContent = txt;
      if (this.snapshotEval) this.snapshotEval.textContent = txt;
    } catch (_) {}
  }

  loadSetupPosition() {
    try {
      const b = new ClientBoard(this.fen);
      if (!b.findKing("w") || !b.findKing("b")) {
        alert("Position must have both a White King and a Black King.");
        return;
      }
      if (this.setupPanel) {
        this.setupPanel.classList.add("hidden");
        this.setupPanel.classList.remove("flex");
      }
      this.setMode("analyze");
      this.loadPosition(b.getFen(), true);
    } catch (e) {
      alert("Invalid setup position: " + e.message);
    }
  }

  openPgnModal() {
    if (this.pgnTextarea) this.pgnTextarea.value = this.exportPGN();
    if (this.pgnModal) {
      this.pgnModal.classList.remove("hidden");
      this.pgnModal.classList.add("flex");
    }
  }

  closePgnModal() {
    if (this.pgnModal) {
      this.pgnModal.classList.add("hidden");
      this.pgnModal.classList.remove("flex");
    }
  }

  exportPGN() {
    const out = [];
    for (let i = 0; i < this.history.length; i += 2) {
      const num = Math.floor(i / 2) + 1;
      const w = this.history[i].move;
      const b = this.history[i + 1] ? " " + this.history[i + 1].move : "";
      out.push(`${num}. ${w}${b}`);
    }
    return out.join(" ");
  }

  parseAndLoadPGN(pgnText) {
    // Strip headers [Event "..."], comments {...}, variations (...), NAGs ($1), and move numbers
    const cleaned = pgnText
      .replace(/\[[^\]]*\]/g, " ")
      .replace(/\{[^}]*\}/g, " ")
      .replace(/\([^)]*\)/g, " ")
      .replace(/\$\d+/g, " ")
      .replace(/\d+\.+/g, " ")
      .replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, " ")
      .trim();
    const tokens = cleaned.split(/\s+/).filter(Boolean);

    let b = new ClientBoard(START_FEN);
    const newHistory = [];
    const newCounts = {};
    const initKey = b.getFen().split(" ").slice(0, 4).join(" ");
    newCounts[initKey] = 1;

    for (const rawTok of tokens) {
      const tok = rawTok.replace(/[+#!?]+$/g, "");
      const legal = b.legalMoves();
      let matched = null;

      if (tok === "O-O" || tok === "0-0") {
        const r = b.side === "w" ? 7 : 0;
        matched = legal.find((m) => m.fr === r && m.fc === 4 && m.tr === r && m.tc === 6);
      } else if (tok === "O-O-O" || tok === "0-0-0") {
        const r = b.side === "w" ? 7 : 0;
        matched = legal.find((m) => m.fr === r && m.fc === 4 && m.tr === r && m.tc === 2);
      } else if (/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(tok)) {
        matched = legal.find((m) => moveToStr(m) === tok);
      } else {
        // Standard Algebraic Notation (SAN)
        let san = tok;
        let promo = null;
        const eqIdx = san.indexOf("=");
        if (eqIdx !== -1) {
          promo = san.slice(eqIdx + 1).toLowerCase();
          san = san.slice(0, eqIdx);
        }
        const destSq = san.slice(-2);
        if (!/^[a-h][1-8]$/.test(destSq)) continue;
        const [tr, tc] = sqToRC(destSq);
        let rest = san.slice(0, -2).replace("x", "");
        let pieceKind = "P";
        if (rest.length > 0 && "KQRBN".includes(rest[0])) {
          pieceKind = rest[0];
          rest = rest.slice(1);
        }
        const candidates = legal.filter((m) => {
          if (m.tr !== tr || m.tc !== tc) return false;
          if (b.grid[m.fr][m.fc].toUpperCase() !== pieceKind) return false;
          if (promo && m.promo !== promo) return false;
          if (!promo && m.promo) return false;
          if (rest.length === 1) {
            if ("abcdefgh".includes(rest)) return "abcdefgh"[m.fc] === rest;
            if ("12345678".includes(rest)) return String(8 - m.fr) === rest;
          } else if (rest.length === 2) {
            return rcToSq(m.fr, m.fc) === rest;
          }
          return true;
        });
        if (candidates.length > 0) matched = candidates[0];
      }

      if (!matched) break;
      const prevEval = b.evaluate();
      const prevWhiteCp = b.side === "w" ? prevEval : -prevEval;
      const nb = b.makeMove(matched);
      const newEval = nb.evaluate();
      const newWhiteCp = nb.side === "w" ? newEval : -newEval;
      const cpLoss = Math.max(0, b.side === "w" ? (prevWhiteCp - newWhiteCp) : (newWhiteCp - prevWhiteCp));
      const badge = cpLoss <= 15 ? "★" : cpLoss <= 35 ? "✓" : cpLoss <= 85 ? "?!" : cpLoss <= 200 ? "?" : "??";

      const key = nb.getFen().split(" ").slice(0, 4).join(" ");
      newCounts[key] = (newCounts[key] || 0) + 1;

      newHistory.push({
        fen: nb.getFen(),
        move: moveToStr(matched),
        badge,
        cpLoss,
        whiteCp: newWhiteCp
      });
      b = nb;
    }

    this.setMode("analyze");
    this.history = newHistory;
    this.historyIndex = newHistory.length;
    this.positionCounts = newCounts;
    this.lastMove = newHistory.length ? newHistory[newHistory.length - 1].move : null;
    this.loadPosition(b.getFen(), false);
    this.updateMoveList();
    this.updateEvalGraphAndAccuracy();
  }

  openFenModal() {
    this.fenInput.value = "";
    this.fenInput.placeholder = "Paste your FEN string here...";
    this.fenModal.classList.remove("hidden");
    this.fenModal.classList.add("flex");
  }

  closeFenModal() {
    this.fenModal.classList.add("hidden");
    this.fenModal.classList.remove("flex");
  }
}

// Bootstrap
window.addEventListener("DOMContentLoaded", () => {
  window.chessApp = new ChessApp();
});
