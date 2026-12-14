import { describe, expect, it } from "vitest";
import seed from "../../data/seed-2026-27.json";
import { botTotal, pabPoints, pabStandings, pabTotals, pabWeekRows, type PabWeek } from "./pab";
import type { Score } from "./types";

type SeedPrediction = {
  home: number | null;
  away: number | null;
  points_recorded: number | string;
};
type SeedWeek = {
  week: number;
  final_home: number | null;
  final_away: number | null;
  predictions: Record<string, SeedPrediction>;
  benchmark_1_1_points: number | string;
};

const pab = seed.points_are_bad;
const seedWeeks = pab.weeks as SeedWeek[];

function toWeek(w: SeedWeek): PabWeek {
  const result: Score | null =
    w.final_home === null || w.final_away === null
      ? null
      : { home: w.final_home, away: w.final_away };
  const predictions: PabWeek["predictions"] = {};
  for (const [name, p] of Object.entries(w.predictions)) {
    predictions[name] = p.home === null || p.away === null ? null : { home: p.home, away: p.away };
  }
  return { week: w.week, result, predictions };
}

describe("pabPoints", () => {
  it("scores the guide's example: predict 2–0, ends 1–1 → 2", () => {
    expect(pabPoints({ home: 2, away: 0 }, { home: 1, away: 1 })).toBe(2);
  });
  it("exact score is 0", () => {
    expect(pabPoints({ home: 1, away: 2 }, { home: 1, away: 2 })).toBe(0);
  });
  it("no prediction is 5", () => {
    expect(pabPoints(null, { home: 0, away: 0 })).toBe(5);
  });
  it("matches golden week 3 (Chelsea 1–2 Arsenal)", () => {
    const r = { home: 1, away: 2 };
    expect(pabPoints({ home: 1, away: 3 }, r)).toBe(1); // James
    expect(pabPoints({ home: 1, away: 2 }, r)).toBe(0); // Jace
    expect(pabPoints({ home: 3, away: 2 }, r)).toBe(2); // Kai
  });
});

describe("2026-27 seed reconciliation", () => {
  const weeks = seedWeeks.map(toWeek);

  it("reproduces every recorded weekly point", () => {
    for (const w of seedWeeks) {
      const week = toWeek(w);
      for (const [name, p] of Object.entries(w.predictions)) {
        if (p.points_recorded === "tbd") {
          expect(week.result, `week ${w.week} should be void`).toBeNull();
          continue;
        }
        expect(
          pabPoints(week.predictions[name] ?? null, week.result!),
          `week ${w.week} ${name}`,
        ).toBe(p.points_recorded);
      }
    }
  });

  it("weeks 10 and 12 are void", () => {
    const voids = weeks.filter((w) => !w.result).map((w) => w.week);
    expect(voids).toEqual(expect.arrayContaining([10, 12]));
  });

  it("reproduces recorded totals and the 1–1 bot", () => {
    const scored = weeks.filter((w) => w.week <= 14);
    expect(pabTotals(pab.players, scored)).toEqual(pab.totals_recorded);
    expect(botTotal(scored)).toBe(pab.benchmark_1_1_total);
  });

  it("ranks Jace first after week 14", () => {
    const table = pabStandings(pab.totals_recorded);
    expect(table[0]).toMatchObject({ player: "Jace", rank: 1, gapToLeader: 0 });
    expect(table.at(-1)).toMatchObject({ player: "Kai", total: 49 });
  });
});

describe("pabWeekRows (history list)", () => {
  it("week 14 (Spurs 1–1 Arsenal): lowest first, bot slotted in, misses score 5", () => {
    const rows = pabWeekRows(
      [
        { name: "Payton", prediction: { home: 3, away: 1 } },
        { name: "Rio", prediction: null },
        { name: "James", prediction: { home: 1, away: 1 } },
        { name: "Jace", prediction: { home: 1, away: 2 } },
      ],
      { home: 1, away: 1 },
    );
    expect(rows.map((r) => [r.name, r.points])).toEqual([
      ["James", 0],
      ["The 1–1 bot", 0],
      ["Jace", 1],
      ["Payton", 2],
      ["Rio", 5],
    ]);
    expect(rows.find((r) => r.name === "Rio")?.prediction).toBeNull();
  });
});
