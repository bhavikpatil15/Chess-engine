"""
board.py - Step 1: Board representation for our chess engine.

Conventions
-----------
- grid[row][col]: row 0 = rank 8 (Black's back rank), row 7 = rank 1.
- col 0 = file 'a', col 7 = file 'h'.
- White pieces are UPPERCASE (P N B R Q K), Black pieces are lowercase.
- Empty squares are '.'.
- Squares are written in algebraic form ("e4"), and converted to
  (row, col) with the helpers below.
"""

START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"

EMPTY = "."
WHITE, BLACK = "w", "b"
VALID_PIECES = "PNBRQKpnbrqk"


# ---------- helpers ----------

def square_to_coords(square):
    """'e4' -> (4, 4). Raises ValueError for bad squares."""
    if len(square) != 2 or square[0] not in "abcdefgh" or square[1] not in "12345678":
        raise ValueError(f"Invalid square: {square!r}")
    col = ord(square[0]) - ord("a")
    row = 8 - int(square[1])
    return row, col


def coords_to_square(row, col):
    """(4, 4) -> 'e4'."""
    if not (0 <= row < 8 and 0 <= col < 8):
        raise ValueError(f"Coordinates out of range: {(row, col)}")
    return "abcdefgh"[col] + str(8 - row)


def color_of(piece):
    """Return WHITE, BLACK, or None for an empty square."""
    if piece == EMPTY:
        return None
    return WHITE if piece.isupper() else BLACK


KNIGHT_OFFSETS = [(-2, -1), (-2, 1), (-1, -2), (-1, 2), (1, -2), (1, 2), (2, -1), (2, 1)]
KING_OFFSETS = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]
BISHOP_DIRS = [(-1, -1), (-1, 1), (1, -1), (1, 1)]
ROOK_DIRS = [(-1, 0), (1, 0), (0, -1), (0, 1)]


def is_square_attacked_grid(grid, row, col, by_color):
    """Is (row, col) attacked by any piece of `by_color` on `grid`?"""
    white = by_color == WHITE

    pawn = "P" if white else "p"
    pr = row + 1 if white else row - 1
    if 0 <= pr < 8:
        for dc in (-1, 1):
            c = col + dc
            if 0 <= c < 8 and grid[pr][c] == pawn:
                return True

    knight = "N" if white else "n"
    for dr, dc in KNIGHT_OFFSETS:
        r, c = row + dr, col + dc
        if 0 <= r < 8 and 0 <= c < 8 and grid[r][c] == knight:
            return True

    king = "K" if white else "k"
    for dr, dc in KING_OFFSETS:
        r, c = row + dr, col + dc
        if 0 <= r < 8 and 0 <= c < 8 and grid[r][c] == king:
            return True

    bishop, rook, queen = ("B", "R", "Q") if white else ("b", "r", "q")
    for directions, slider in ((BISHOP_DIRS, bishop), (ROOK_DIRS, rook)):
        for dr, dc in directions:
            r, c = row + dr, col + dc
            while 0 <= r < 8 and 0 <= c < 8:
                piece = grid[r][c]
                if piece != EMPTY:
                    if piece == slider or piece == queen:
                        return True
                    break
                r += dr
                c += dc
    return False


# ---------- the board ----------

class Board:
    def __init__(self, fen=START_FEN):
        self.set_fen(fen)

    # --- FEN in / out ---

    def set_fen(self, fen):
        """Load a position from a FEN string."""
        parts = fen.split()
        if len(parts) != 6:
            raise ValueError("FEN must have 6 fields")
        placement, side, castling, ep, half, full = parts

        ranks = placement.split("/")
        if len(ranks) != 8:
            raise ValueError("FEN placement must have 8 ranks")

        grid = []
        for rank in ranks:
            row = []
            for ch in rank:
                if ch.isdigit():
                    row.extend([EMPTY] * int(ch))
                elif ch in VALID_PIECES:
                    row.append(ch)
                else:
                    raise ValueError(f"Bad character in FEN: {ch!r}")
            if len(row) != 8:
                raise ValueError(f"Rank {rank!r} does not add up to 8 squares")
            grid.append(row)

        if side not in (WHITE, BLACK):
            raise ValueError("Side to move must be 'w' or 'b'")

        # Reject pawns on first or eighth rank
        for col in range(8):
            if grid[0][col] in ("P", "p") or grid[7][col] in ("P", "p"):
                raise ValueError("Pawns cannot be on the 1st or 8th rank")

        # Validate king counts and adjacency
        wk = bk = None
        w_kings = b_kings = 0
        for r in range(8):
            for c in range(8):
                if grid[r][c] == "K":
                    w_kings += 1
                    wk = (r, c)
                elif grid[r][c] == "k":
                    b_kings += 1
                    bk = (r, c)
        if w_kings != 1 or b_kings != 1:
            raise ValueError(f"Must have exactly 1 White king and 1 Black king (got {w_kings}, {b_kings})")
        if abs(wk[0] - bk[0]) <= 1 and abs(wk[1] - bk[1]) <= 1:
            raise ValueError("Kings cannot be adjacent")

        # Validate castling rights
        if castling != "-":
            if not castling or any(c not in "KQkq" for c in castling) or len(set(castling)) != len(castling):
                raise ValueError(f"Invalid castling rights: {castling!r}")
            if "K" in castling and (grid[7][4] != "K" or grid[7][7] != "R"):
                raise ValueError("White kingside castling right inconsistent with king/rook position")
            if "Q" in castling and (grid[7][4] != "K" or grid[7][0] != "R"):
                raise ValueError("White queenside castling right inconsistent with king/rook position")
            if "k" in castling and (grid[0][4] != "k" or grid[0][7] != "r"):
                raise ValueError("Black kingside castling right inconsistent with king/rook position")
            if "q" in castling and (grid[0][4] != "k" or grid[0][0] != "r"):
                raise ValueError("Black queenside castling right inconsistent with king/rook position")

        # Validate en passant square
        if ep != "-":
            ep_r, ep_c = square_to_coords(ep)
            if side == WHITE:
                if ep_r != 2 or grid[2][ep_c] != EMPTY or grid[1][ep_c] != EMPTY or grid[3][ep_c] != "p":
                    raise ValueError(f"Invalid en passant target for White: {ep!r}")
            else:
                if ep_r != 5 or grid[5][ep_c] != EMPTY or grid[6][ep_c] != EMPTY or grid[4][ep_c] != "P":
                    raise ValueError(f"Invalid en passant target for Black: {ep!r}")

        # Validate clocks
        try:
            halfmove = int(half)
            fullmove = int(full)
        except ValueError:
            raise ValueError("Halfmove clock and fullmove number must be integers")
        if halfmove < 0:
            raise ValueError(f"Halfmove clock cannot be negative: {halfmove}")
        if fullmove < 1:
            raise ValueError(f"Fullmove number must be >= 1: {fullmove}")

        # Side not to move must not be in check (also rejects both kings in check)
        non_mover = BLACK if side == WHITE else WHITE
        non_mover_king = bk if non_mover == BLACK else wk
        if is_square_attacked_grid(grid, non_mover_king[0], non_mover_king[1], side):
            raise ValueError("Side not to move cannot be in check")

        self.grid = grid
        self.side_to_move = side
        self.castling = castling              # e.g. "KQkq" or "-"
        self.en_passant = None if ep == "-" else ep
        self.halfmove_clock = halfmove
        self.fullmove_number = fullmove
        self.last_captured = None
        self.last_promotion = None
        self.repetition_history = [self.position_key()]

    def get_fen(self):
        """Return the current position as a FEN string."""
        ranks = []
        for row in self.grid:
            s, empty = "", 0
            for piece in row:
                if piece == EMPTY:
                    empty += 1
                else:
                    if empty:
                        s += str(empty)
                        empty = 0
                    s += piece
            if empty:
                s += str(empty)
            ranks.append(s)
        return (
            f"{'/'.join(ranks)} {self.side_to_move} {self.castling} "
            f"{self.en_passant or '-'} {self.halfmove_clock} {self.fullmove_number}"
        )

    # --- access ---

    def piece_at(self, square):
        row, col = square_to_coords(square)
        return self.grid[row][col]

    def set_piece(self, square, piece):
        if piece != EMPTY and piece not in VALID_PIECES:
            raise ValueError(f"Invalid piece: {piece!r}")
        row, col = square_to_coords(square)
        self.grid[row][col] = piece

    def pieces(self, color):
        """Yield (row, col, piece) for every piece of the given color."""
        for row in range(8):
            for col in range(8):
                piece = self.grid[row][col]
                if piece != EMPTY and color_of(piece) == color:
                    yield row, col, piece

    def find_king(self, color):
        """Return (row, col) of the king, or None if missing."""
        target = "K" if color == WHITE else "k"
        for row in range(8):
            for col in range(8):
                if self.grid[row][col] == target:
                    return row, col
        return None

    def position_key(self):
        """
        Hashable identity for repetition detection:
        piece placement, side to move, castling rights, and available en passant.
        """
        ep_key = None
        if self.en_passant:
            er, ec = square_to_coords(self.en_passant)
            pawn = "P" if self.side_to_move == WHITE else "p"
            pr = 3 if self.side_to_move == WHITE else 4
            if any(0 <= ec + dc < 8 and self.grid[pr][ec + dc] == pawn for dc in (-1, 1)):
                ep_key = self.en_passant
        return (
            "".join("".join(row) for row in self.grid),
            self.side_to_move,
            self.castling,
            ep_key,
        )

    def copy(self):
        """Independent copy (used constantly by move generation and search)."""
        new = Board.__new__(Board)
        new.grid = [row[:] for row in self.grid]
        new.side_to_move = self.side_to_move
        new.castling = self.castling
        new.en_passant = self.en_passant
        new.halfmove_clock = self.halfmove_clock
        new.fullmove_number = self.fullmove_number
        new.last_captured = self.last_captured
        new.last_promotion = self.last_promotion
        new.repetition_history = self.repetition_history[:]
        return new

    # --- display ---

    def __str__(self):
        lines = []
        for row in range(8):
            lines.append(f"{8 - row}  " + " ".join(self.grid[row]))
        lines.append("")
        lines.append("   a b c d e f g h")
        return "\n".join(lines)


# ---------- quick self-test ----------

if __name__ == "__main__":
    b = Board()
    print(b)
    print()
    print("Side to move:", b.side_to_move)
    print("FEN:", b.get_fen())

    # FEN round trip
    assert b.get_fen() == START_FEN

    # Piece lookups
    assert b.piece_at("e1") == "K"
    assert b.piece_at("d8") == "q"
    assert b.piece_at("e4") == EMPTY
    assert b.find_king(WHITE) == (7, 4)
    assert b.find_king(BLACK) == (0, 4)

    # Coordinate helpers
    assert square_to_coords("a8") == (0, 0)
    assert square_to_coords("h1") == (7, 7)
    assert coords_to_square(4, 4) == "e4"

    # Counting pieces
    assert len(list(b.pieces(WHITE))) == 16
    assert len(list(b.pieces(BLACK))) == 16

    # Custom position (after 1.e4 c5)
    b2 = Board("rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq c6 0 2")
    assert b2.piece_at("e4") == "P"
    assert b2.piece_at("c5") == "p"
    assert b2.en_passant == "c6"
    assert b2.get_fen() == "rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq c6 0 2"

    # Copy is independent
    c = b.copy()
    c.set_piece("e2", EMPTY)
    assert b.piece_at("e2") == "P"

    print("\nAll tests passed.")
