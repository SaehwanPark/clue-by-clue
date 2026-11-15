import { describe, expect, it } from "vitest";
import {
  applyAutoClick,
  applyHintReveal,
  beginAutoPlay,
  chordTile,
  createGame,
  elapsedMs,
  isPaused,
  mineReviewCells,
  pauseGame,
  primaryAction,
  resumeGame,
  revealTile,
  toggleFlag,
  toGameView,
  type GameConfig,
  type StartReport,
} from "../src/domain/game.js";
import { boardFromMines, coord, index, playingGame } from "./helpers.js";

const CLASSIC: GameConfig = {
  width: 9,
  height: 9,
  mines: 10,
  startMode: "classic",
  autoStart: null,
};

describe("classic game transitions", () => {
  it("generates on the first reveal, starts the timer, and counts one valid input", () => {
    const game = createGame({ gameId: "g1", seed: 7, config: CLASSIC });
    expect(game.status.kind).toBe("awaitingFirstReveal");
    expect(game.truth).toBeNull();
    const after = revealTile(game, { row: 0, col: 0 }, 1000);
    expect(after.status.kind).toBe("playing");
    expect(after.truth).not.toBeNull();
    expect(after.truth?.mines[0]).toBe(0);
    expect(after.startedAt).toBe(1000);
    expect(after.inputs).toEqual({ total: 1, valid: 1, wasted: 0 });
    expect(elapsedMs(after, 1500)).toBe(500);
    expect(after.baseline).not.toBeNull();
  });

  it("disables flags before the classic first reveal and after the game ends", () => {
    const game = createGame({ gameId: "g1", seed: 7, config: CLASSIC });
    expect(toggleFlag(game, { row: 0, col: 0 }, 100)).toBe(game);
    const truth = boardFromMines(3, 3, [8]);
    const won = revealTile(playingGame(truth), coord(0, 3), 0);
    expect(won.status.kind).toBe("won");
    expect(toggleFlag(won, coord(0, 3), 10)).toBe(won);
  });

  it("starts healthily but never places a mine under the first reveal", () => {
    for (let seed = 0; seed < 50; seed += 1) {
      const game = createGame({ gameId: `g${seed}`, seed, config: CLASSIC });
      const after = revealTile(game, { row: 4, col: 4 }, 10);
      expect(after.status.kind === "lost").toBe(false);
      expect(after.truth?.mines[40]).toBe(0);
    }
  });
});

describe("hint reveal transitions", () => {
  it("lets a zero hint cascade and increments the deduced counter once", () => {
    const truth = boardFromMines(3, 3, [8]);
    const game = playingGame(truth);
    const after = applyHintReveal(game, coord(0, 3), 500, "deduced");
    expect(after.status.kind).toBe("won");
    expect(after.hints).toEqual({ deduced: 1, rescue: 0 });
    expect(after.revealed.reduce((total, value) => total + value, 0)).toBe(8);
    expect(after.endedAt).toBe(500);
  });

  it("refuses to open a mine or an already open hint target", () => {
    const truth = boardFromMines(3, 3, [8]);
    const game = playingGame(truth, [0]);
    expect(applyHintReveal(game, { row: 2, col: 2 }, 10, "deduced")).toBe(game);
    expect(applyHintReveal(game, coord(0, 3), 10, "deduced")).toBe(game);
  });

  it("preserves already-counted inputs when a hint reveal is applied", () => {
    const truth = boardFromMines(3, 3, [8]);
    const game = playingGame(truth, [0], [], {
      inputs: { total: 3, valid: 1, wasted: 2 },
    });
    const after = applyHintReveal(game, { row: 1, col: 1 }, 10, "deduced");
    expect(after.inputs).toEqual({ total: 3, valid: 1, wasted: 2 });
    expect(after.hints).toEqual({ deduced: 1, rescue: 0 });
  });

  it("does not start the timer for a hint before the first human move", () => {
    const truth = boardFromMines(3, 3, [8]);
    const game = playingGame(truth, [0], [], { startedAt: null });
    const after = applyHintReveal(game, coord(1, 3), 500, "deduced");
    expect(after.startedAt).toBeNull();
    expect(elapsedMs(after, 1500)).toBe(0);
  });

  it("increments the rescue counter for a safe rescue reveal", () => {
    const truth = boardFromMines(3, 3, [8]);
    const game = playingGame(truth);
    const after = applyHintReveal(game, coord(1, 3), 10, "rescue");
    expect(after.hints).toEqual({ deduced: 0, rescue: 1 });
    expect(after.revealed[1]).toBe(1);
  });
});

describe("flag and counter rules", () => {
  it("counts toggling a closed cell as valid and opening a flagged cell as wasted", () => {
    const truth = boardFromMines(3, 3, [0]);
    const game = playingGame(truth);
    const flagged = toggleFlag(game, coord(4, 3), 10);
    expect(flagged.flags[4]).toBe(1);
    expect(flagged.inputs).toEqual({ total: 1, valid: 1, wasted: 0 });
    const wasted = revealTile(flagged, coord(4, 3), 10);
    expect(wasted.revealed[4]).toBe(0);
    expect(wasted.inputs).toEqual({ total: 2, valid: 1, wasted: 1 });
  });

  it("counts a flag on an open cell as wasted and ignores inputs after termination", () => {
    const truth = boardFromMines(3, 3, [0]);
    const game = playingGame(truth, [8]);
    const wasted = toggleFlag(game, coord(8, 3), 10);
    expect(wasted.inputs).toEqual({ total: 1, valid: 0, wasted: 1 });
    const winTruth = boardFromMines(3, 3, [8]);
    const won = revealTile(playingGame(winTruth), coord(0, 3), 5);
    expect(won.status.kind).toBe("won");
    expect(toggleFlag(won, coord(0, 3), 10)).toBe(won);
  });

  it("allows more flags than mines because the remaining count is an estimate", () => {
    const truth = boardFromMines(3, 3, [0]);
    const game = playingGame(truth);
    const first = toggleFlag(game, coord(1, 3), 10);
    const second = toggleFlag(first, coord(2, 3), 20);
    expect(second.flags[1]).toBe(1);
    expect(second.flags[2]).toBe(1);
    expect(second.config.mines - 2).toBe(-1);
  });
});

describe("chord rules", () => {
  it("opens all unflagged neighbours as one valid input when flag count matches", () => {
    const truth = boardFromMines(3, 3, [4]);
    const game = playingGame(truth, [0], [4]);
    const after = chordTile(game, coord(0, 3), 100);
    expect(after.status.kind).toBe("playing");
    expect(after.revealed[1]).toBe(1);
    expect(after.revealed[3]).toBe(1);
    expect(after.inputs).toEqual({ total: 1, valid: 1, wasted: 0 });
    expect(after.revision).toBe(1);
  });

  it("treats a mismatched flag count as a misclick without counting an input", () => {
    const truth = boardFromMines(3, 3, [4]);
    const game = playingGame(truth, [0]);
    const after = chordTile(game, coord(0, 3), 100);
    expect(after).toBe(game);
    expect(after.revealed).toEqual(game.revealed);
    expect(after.inputs).toEqual({ total: 0, valid: 0, wasted: 0 });
    expect(after.startedAt).toBe(game.startedAt);
  });

  it("does not count a click on a fully opened number as an input", () => {
    const truth = boardFromMines(3, 3, [4]);
    // The center number is open, its mine neighbour is flagged, and every other neighbour is open.
    const game = playingGame(truth, [0, 1, 2, 3, 5, 6, 7, 8], [4]);
    const after = chordTile(game, coord(0, 3), 100);
    expect(after).toBe(game);
    expect(after.inputs).toEqual({ total: 0, valid: 0, wasted: 0 });
  });

  it("does not start the timer for a misclicked chord", () => {
    const truth = boardFromMines(3, 3, [4]);
    const game = playingGame(truth, [0], [], { startedAt: null });
    const after = chordTile(game, coord(0, 3), 100);
    expect(after.startedAt).toBeNull();
    expect(after.inputs.total).toBe(0);
  });

  it("prioritizes loss even when the same chord would open the final safe cells", () => {
    const truth = boardFromMines(2, 2, [3]);
    // Flag 1 is safe but wrong for the chord. The chord would open 2 (last safe) and 3 (mine).
    const game = playingGame(truth, [0], [1]);
    const after = chordTile(game, coord(0, 2), 200);
    expect(after.status.kind).toBe("lost");
    expect(after.endedAt).toBe(200);
    expect(after.inputs).toEqual({ total: 1, valid: 1, wasted: 0 });
    expect(after.revealed[2]).toBe(0);
  });

  it("routes an already-open number through chord as a single transaction", () => {
    const truth = boardFromMines(3, 3, [4]);
    const game = playingGame(truth, [0], [4]);
    const after = primaryAction(game, coord(0, 3), 10);
    expect(after.revealed[1]).toBe(1);
    expect(after.inputs.total).toBe(1);
  });
});

describe("win, loss, and public projection", () => {
  it("wins when all safe cells are revealed, stops the clock, and never requires mine flags", () => {
    const truth = boardFromMines(3, 3, [8]);
    const game = playingGame(truth);
    const win = revealTile(game, coord(0, 3), 300);
    expect(win.status.kind).toBe("won");
    expect(win.endedAt).toBe(300);
    expect(win.flags.every((flag) => flag === 0)).toBe(true);
    expect(elapsedMs(win, 9999)).toBe(300);
  });

  it("loses on a mine and exposes mines only after termination", () => {
    const truth = boardFromMines(2, 2, [3]);
    const game = playingGame(truth);
    const before = toGameView(game);
    expect(before.endedMines).toEqual([]);
    const lost = revealTile(game, coord(3, 2), 400);
    expect(lost.status.kind).toBe("lost");
    expect(lost.endedAt).toBe(400);
    expect(toGameView(lost).endedMines).toEqual([3]);
  });

  it("keeps flags closed during zero expansion", () => {
    const truth = boardFromMines(4, 4, [15]);
    const game = playingGame(truth, [], [5]);
    const after = revealTile(game, coord(0, 4), 10);
    expect(after.revealed[5]).toBe(0);
    expect(after.flags[5]).toBe(1);
  });
});

function firstSafeIndex(game: ReturnType<typeof createGame>): number {
  const truth = game.truth;
  if (truth === null) throw new Error("missing truth");
  const index = Array.from(truth.mines).findIndex((value) => value === 0);
  if (index < 0) throw new Error("missing safe cell");
  return index;
}

describe("automatic start transitions", () => {
  const AUTO: GameConfig = {
    width: 2,
    height: 2,
    mines: 1,
    startMode: "auto",
    autoStart: { targetSafeCount: 2, clickLimit: 5 },
  };

  it("prepares a fixed board and applies auto clicks without player input counters", () => {
    const game = createGame({ gameId: "a1", seed: 5, config: AUTO });
    expect(game.status.kind).toBe("preparingAutoStart");
    expect(game.truth).not.toBeNull();
    const safe = firstSafeIndex(game);
    const after = applyAutoClick(game, coord(safe, 2));
    expect(after.inputs).toEqual({ total: 0, valid: 0, wasted: 0 });
    expect(after.revision).toBe(1);
  });

  it("refuses to open a mine during automatic start", () => {
    const game = createGame({ gameId: "a1", seed: 5, config: AUTO });
    const truth = game.truth;
    if (truth === null) throw new Error("missing truth");
    const mine = Array.from(truth.mines).findIndex((value) => value === 1);
    expect(() => applyAutoClick(game, coord(mine, 2))).toThrow(/mine/);
  });

  it("ends as autoCleared when automatic reveals finish all safe cells", () => {
    const game = createGame({ gameId: "a1", seed: 5, config: AUTO });
    const truth = game.truth;
    if (truth === null) throw new Error("missing truth");
    let current = game;
    for (let index = 0; index < truth.grid.count; index += 1) {
      if (truth.mines[index] === 1) continue;
      if (current.status.kind !== "preparingAutoStart") break;
      current = applyAutoClick(current, coord(index, 2));
    }
    expect(current.status.kind).toBe("autoCleared");
  });

  it("waits until the first human input to start the timer after auto handoff", () => {
    const game = createGame({ gameId: "a1", seed: 5, config: AUTO });
    const safe = firstSafeIndex(game);
    const opened = applyAutoClick(game, coord(safe, 2));
    const report: StartReport = {
      autoClicks: [coord(safe, 2)],
      openedByAuto: 1,
      goalK: 2,
      clickLimit: 5,
      halt: { kind: "clickLimit", provenSafeCandidates: 1, analysisComplete: true },
      handoffSafeCandidates: 1,
      analysisComplete: true,
    };
    const playing = beginAutoPlay(opened, report);
    expect(playing.startedAt).toBeNull();
    expect(playing.autoStart).toEqual(report);
    expect(playing.baseline).not.toBeNull();
    expect(elapsedMs(playing, 5000)).toBe(0);

    const truth = playing.truth;
    if (truth === null) throw new Error("missing prepared board");
    const closedIndex = Array.from(playing.revealed).findIndex((value) => value === 0);
    const playerMove = toggleFlag(playing, coord(closedIndex, truth.grid.width), 5000);
    expect(playerMove.startedAt).toBe(5000);
    expect(elapsedMs(playerMove, 6500)).toBe(1500);
  });
});

describe("pause and mine review", () => {
  it("freezes elapsed time and ignores board input while paused", () => {
    const truth = boardFromMines(3, 3, [8]);
    const game = playingGame(truth, [], [], { startedAt: 1000 });
    const paused = pauseGame(game, 1500);
    expect(isPaused(paused)).toBe(true);
    expect(elapsedMs(paused, 9999)).toBe(500);
    expect(revealTile(paused, coord(0, 3), 1600)).toBe(paused);
    expect(toggleFlag(paused, coord(1, 3), 1600)).toBe(paused);

    const resumed = resumeGame(paused, 2500);
    expect(isPaused(resumed)).toBe(false);
    expect(resumed.pausedMs).toBe(1000);
    expect(elapsedMs(resumed, 3000)).toBe(1000);
  });

  it("does not pause a finished game", () => {
    const truth = boardFromMines(3, 3, [8]);
    const won = revealTile(playingGame(truth), coord(0, 3), 100);
    expect(won.status.kind).toBe("won");
    expect(pauseGame(won, 200)).toBe(won);
  });

  it("separates correct flags, exploded mines, undiscovered mines, and wrong flags", () => {
    const truth = boardFromMines(3, 3, [0, 4, 8]);
    const game = playingGame(truth, [], [0, 1]);
    const lost = revealTile(game, coord(8, 3), 400);
    expect(lost.status.kind).toBe("lost");
    const review = new Map(mineReviewCells(lost).map((cell) => [cell.index, cell.kind]));

    expect(review.get(index(0, 0, 3))).toBe("correctFlag");
    expect(review.get(index(2, 2, 3))).toBe("exploded");
    expect(review.get(index(1, 1, 3))).toBe("undiscovered");
    expect(review.get(index(0, 1, 3))).toBe("wrongFlag");
  });

  it("does not expose the mine review before the game ends", () => {
    const truth = boardFromMines(3, 3, [8]);
    const game = playingGame(truth, [], [8]);
    expect(toGameView(game).mineReview).toEqual([]);
    const won = revealTile(game, coord(0, 3), 100);
    expect(toGameView(won).mineReview).toEqual([{ index: 8, kind: "correctFlag" }]);
  });
});

describe("public snapshot boundaries", () => {
  it("keeps the truth out of the player snapshot while playing", () => {
    const truth = boardFromMines(4, 4, [0, 1, 2]);
    const game = playingGame(truth, [10]);
    const snapshot = {
      ...toGameView(game),
    };
    expect(snapshot.endedMines).toEqual([]);
    expect(snapshot.cells[0]).toEqual({ index: 0, state: "closed", adjacent: null });
  });

  it("includes revealed numbers only for open cells", () => {
    const truth = boardFromMines(3, 3, [0]);
    const game = playingGame(truth, [4]);
    const view = toGameView(game);
    expect(view.cells[4]).toEqual({ index: 4, state: "open", adjacent: 1 });
    expect(view.cells[0]).toEqual({ index: 0, state: "closed", adjacent: null });
  });
});
