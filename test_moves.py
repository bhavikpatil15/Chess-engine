"""
test_moves.py - Phase 1: Perft, FEN validation, draw rules, regression tests,
and differential testing against python-chess.
"""

import random
import sys
import time
from board import Board, START_FEN
from moves import (
    perft, legal_moves, make_move, parse_move, game_status,
    can_claim_draw, can_claim_fifty_moves, can_claim_threefold_repetition,
    is_insufficient_material,
)

# (name, FEN, [expected counts for depth 1, 2, 3, ...])
PERFT_TESTS = [
    ("Start position",
     START_FEN,
     [20, 400, 8902, 197281]),
    ("Kiwipete (castling, pins, captures)",
     "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
     [48, 2039, 97862]),
    ("Endgame (en passant, discovered checks)",
     "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1",
     [14, 191, 2812, 43238]),
    ("Promotions and castling rights",
     "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1",
     [6, 264, 9467]),
    ("Mixed middlegame",
     "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8",
     [44, 1486, 62379]),
    ("Symmetric middlegame",
     "r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10",
     [46, 2079, 89890]),
]


def test_fen_validation():
    invalid_fens = [
        "8/8/8/8/8/8/8/8 w - - 0 1",                                              # missing kings
        "4k3/8/8/8/8/8/8/8 w - - 0 1",                                             # missing white king
        "4k3/8/8/8/8/8/4K3/4K3 w - - 0 1",                                         # multiple white kings
        "8/8/8/4k3/4K3/8/8/8 w - - 0 1",                                           # adjacent kings
        "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkqX - 0 1",              # invalid castling
        "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN1 w KQkq - 0 1",               # K right without h1 rook
        "4k3/8/8/8/8/8/8/4K3 w - e3 0 1",                                          # invalid ep for white
        "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e3 0 1",            # ep for wrong side
        "4k3/P7/8/8/8/8/8/4K3 w - - 0 1",                                          # valid? yes, rank 7
        "P3k3/8/8/8/8/8/8/4K3 w - - 0 1",                                          # pawn on 8th rank
        "4k3/8/8/8/8/8/8/p3K3 w - - 0 1",                                          # pawn on 1st rank
        "4k3/8/8/8/8/8/8/4K3 x - - 0 1",                                           # invalid side
        "4k3/8/8/8/8/8/8/4K3 w - - -1 1",                                          # negative halfmove
        "4k3/8/8/8/8/8/8/4K3 w - - 0 0",                                           # fullmove < 1
        "4k3/4R3/8/8/8/8/8/4K3 w - - 0 1",                                         # non-mover in check
    ]
    # Remove the valid one from invalid list
    invalid_fens = [f for f in invalid_fens if not f.startswith("4k3/P7/")]
    for fen in invalid_fens:
        try:
            Board(fen)
            raise AssertionError(f"Expected ValueError for invalid FEN: {fen}")
        except ValueError:
            pass
    print("FEN validation tests OK")


def test_regression_positions():
    # Insufficient material: K vs K
    assert game_status(Board("8/8/8/8/8/2k5/8/K7 w - - 0 1")) == "insufficient_material"
    # Two knights vs lone king must NOT be auto-declared insufficient material
    assert game_status(Board("8/8/8/8/8/2k5/8/K5NN w - - 0 1")) == "ongoing"
    assert not is_insufficient_material(Board("8/8/8/8/8/2k5/8/K5NN w - - 0 1"))

    # Stalemate
    assert game_status(Board("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")) == "stalemate"

    # Checkmate
    assert game_status(Board("7k/6Q1/6K1/8/8/8/8/8 b - - 0 1")) == "checkmate"
    # Checkmate takes precedence over 75-move rule
    assert game_status(Board("7k/6Q1/6K1/8/8/8/8/8 b - - 150 76")) == "checkmate"

    # 50-move rule (claim available, not automatic)
    b50 = Board("7k/8/8/8/8/8/R7/K7 w - - 100 51")
    assert game_status(b50) == "ongoing"
    assert can_claim_fifty_moves(b50)
    assert can_claim_draw(b50)

    # 75-move rule (automatic draw)
    b75 = Board("7k/8/8/8/8/8/R7/K7 w - - 150 76")
    assert game_status(b75) == "seventyfive_move_rule"

    # Threefold & fivefold repetition sequence
    b = Board()
    seq = ["g1f3", "g8f6", "f3g1", "f6g8"]
    for cycle in range(4):
        for i, mv_str in enumerate(seq):
            mv = parse_move(b, mv_str)
            assert mv is not None
            if cycle == 1 and i == 3:
                # Intended move creates 3rd occurrence
                assert can_claim_threefold_repetition(b, mv)
            b = make_move(b, mv)
    assert game_status(b) == "fivefold_repetition"

    # Pinned en passant capture (horizontal pin on rank 5: Ka5, Pe5, pd5, Rh5)
    ep_pin = Board("8/8/8/K2pP2r/8/8/8/4k3 w - d6 0 1")
    ep_moves = [str(m) for m in legal_moves(ep_pin)]
    assert "e5d6" not in ep_moves, "Pinned en passant capture should be illegal"

    # Underpromotions
    promo_b = Board("4k3/P7/8/8/8/8/8/4K3 w - - 0 1")
    promo_moves = {str(m) for m in legal_moves(promo_b)}
    for p in ("a7a8q", "a7a8r", "a7a8b", "a7a8n"):
        assert p in promo_moves

    print("Regression tests OK")


def test_differential_python_chess(num_positions=1000):
    try:
        import chess
    except ImportError:
        print("python-chess not installed; skipping differential test")
        return

    rng = random.Random(42)
    checked = 0
    for _ in range(num_positions // 10):
        cb = chess.Board()
        my_b = Board(cb.fen())
        for _ in range(25):
            if cb.is_game_over():
                break
            ref_moves = {m.uci() for m in cb.legal_moves}
            my_moves = {str(m) for m in legal_moves(my_b)}
            assert ref_moves == my_moves, (
                f"Move mismatch at {cb.fen()}:\n"
                f"  missing: {ref_moves - my_moves}\n"
                f"  extra:   {my_moves - ref_moves}"
            )
            checked += 1
            chosen_uci = rng.choice(sorted(ref_moves))
            cb.push_uci(chosen_uci)
            my_b = make_move(my_b, parse_move(my_b, chosen_uci))
    print(f"Differential test against python-chess OK ({checked} random positions verified)")


if __name__ == "__main__":
    run_full = "--full" in sys.argv
    all_ok = True
    for name, fen, expected in PERFT_TESTS:
        print(name)
        board = Board(fen)
        for depth, want in enumerate(expected, start=1):
            t = time.time()
            got = perft(board, depth)
            ok = got == want
            all_ok &= ok
            print(f"  depth {depth}: {got:>7} (expected {want:>7})  "
                  f"{'OK' if ok else 'MISMATCH'}  [{time.time() - t:.1f}s]")

    if run_full:
        print("Deep Perft (--full): Start depth 5 & Kiwipete depth 4")
        assert perft(Board(START_FEN), 5) == 4865609
        assert perft(Board("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1"), 4) == 4085603
        print("Deep Perft OK")

    test_fen_validation()
    test_regression_positions()
    test_differential_python_chess(1500)

    print("\nALL PASSED" if all_ok else "\nSOME TESTS FAILED")
