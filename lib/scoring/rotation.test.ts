import { describe, expect, it } from "vitest";
import seed from "../../data/seed-2026-27.json";
import { chooserForWeek, PAB_ROTATION_2026_27 } from "./rotation";

describe("chooserForWeek", () => {
  it("matches every chooser recorded in the 2026-27 sheet", () => {
    for (const w of seed.points_are_bad.weeks) {
      expect(chooserForWeek(PAB_ROTATION_2026_27, w.week), `week ${w.week}`).toBe(w.chooser);
    }
  });
  it("respects an admin override for one week only", () => {
    expect(chooserForWeek(PAB_ROTATION_2026_27, 16)).toBe("Payton");
    expect(chooserForWeek(PAB_ROTATION_2026_27, 16, { 16: "Kai" })).toBe("Kai");
    expect(chooserForWeek(PAB_ROTATION_2026_27, 17, { 16: "Kai" })).toBe("Rio");
  });
});
