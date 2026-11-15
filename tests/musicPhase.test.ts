import { describe, expect, it } from "vitest";
import type { CellIndex } from "../src/domain/grid.js";
import { activeMusicPhase, musicPhaseForProgress } from "../src/ui/musicPhase.js";
import { boardFromMines, playingGame } from "./helpers.js";

const baselineRevealed = [0, 1, 2, 3].map((index) => ({
  index: index as CellIndex,
  adjacent: 0,
}));

describe("background music phases", () => {
  it("maps progress thirds to calm, steady, and intense bands", () => {
    expect(musicPhaseForProgress(-1)).toBe("calm");
    expect(musicPhaseForProgress(0)).toBe("calm");
    expect(musicPhaseForProgress(0.32)).toBe("calm");
    expect(musicPhaseForProgress(1 / 3)).toBe("steady");
    expect(musicPhaseForProgress(0.66)).toBe("steady");
    expect(musicPhaseForProgress(2 / 3)).toBe("intense");
    expect(musicPhaseForProgress(1)).toBe("intense");
  });

  it("uses player progress after the automatic handoff baseline", () => {
    const truth = boardFromMines(3, 3, [8]);
    const baseline = {
      width: 3,
      height: 3,
      mines: 1,
      revealed: baselineRevealed,
      flags: [],
      firstRevealDone: true,
    };
    const start = playingGame(truth, [0, 1, 2, 3], [], { baseline });
    expect(activeMusicPhase(start)).toBe("calm");
    const middle = playingGame(truth, [0, 1, 2, 3, 4, 5], [], { baseline });
    expect(activeMusicPhase(middle)).toBe("steady");
    const late = playingGame(truth, [0, 1, 2, 3, 4, 5, 6, 7], [], { baseline });
    expect(activeMusicPhase(late)).toBe("intense");
  });

  it("silences music when paused or finished", () => {
    const truth = boardFromMines(3, 3, [8]);
    const game = playingGame(truth, [0]);
    expect(activeMusicPhase(game)).toBe("calm");
    expect(activeMusicPhase({ ...game, pausedAt: 10 })).toBeNull();
    expect(activeMusicPhase({ ...game, status: { kind: "won" }, endedAt: 10 })).toBeNull();
    expect(
      activeMusicPhase({ ...game, status: { kind: "lost", exploded: [] }, endedAt: 10 }),
    ).toBeNull();
  });
});
