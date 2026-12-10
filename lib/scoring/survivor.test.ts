import { describe, expect, it } from "vitest";
import {
  canPick,
  clubsLeft,
  survivorOutcome,
  survivorStandings,
  type ScoredPick,
} from "./survivor";

describe("survivorOutcome", () => {
  it("home win / draw / away win", () => {
    expect(survivorOutcome(true, { home: 2, away: 1 })).toBe("win");
    expect(survivorOutcome(false, { home: 2, away: 1 })).toBe("loss");
    expect(survivorOutcome(true, { home: 1, away: 1 })).toBe("draw");
  });
  it("postponed is void", () => {
    expect(survivorOutcome(true, null, true)).toBe("void");
  });
});

describe("clubs left and re-picks", () => {
  const picks: ScoredPick[] = [
    { club: "ARS", outcome: "win" },
    { club: "BHA", outcome: "loss" },
    { club: "BHA", outcome: "win" },
    { club: "CHE", outcome: "draw" },
  ];
  it("only wins tick a club off", () => {
    const left = clubsLeft(picks);
    expect(left).toHaveLength(18);
    expect(left).not.toContain("ARS");
    expect(left).not.toContain("BHA");
    expect(left).toContain("CHE");
  });
  it("a club that drew or lost can be picked again; a winner cannot", () => {
    expect(canPick("CHE", picks)).toBe(true);
    expect(canPick("ARS", picks)).toBe(false);
  });
});

describe("survivorStandings", () => {
  it("shares positions on ties (MW15 table)", () => {
    const t = survivorStandings({
      James: 12,
      Andrew: 14,
      Jace: 14,
      Rio: 15,
      Payton: 16,
      Kai: 17,
      Dustin: 19,
    });
    expect(t.map((r) => [r.player, r.rank])).toEqual([
      ["James", 1],
      ["Andrew", 2],
      ["Jace", 2],
      ["Rio", 4],
      ["Payton", 5],
      ["Kai", 6],
      ["Dustin", 7],
    ]);
  });
});
