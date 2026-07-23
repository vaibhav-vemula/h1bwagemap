import { describe, expect, it } from "vitest";
import { getGapToNextLevel, getWageLevel } from "./wage-level";

const thresholds = {
  level1_wage: 60000,
  level2_wage: 75000,
  level3_wage: 90000,
  level4_wage: 110000,
};

const noData = {
  level1_wage: null,
  level2_wage: null,
  level3_wage: null,
  level4_wage: null,
};

describe("getWageLevel", () => {
  it("returns null when no threshold data exists", () => {
    expect(getWageLevel(80000, noData)).toBeNull();
  });

  it("returns below-level-1 for a salary under the lowest threshold", () => {
    expect(getWageLevel(59999, thresholds)).toBe("below-level-1");
  });

  it("returns level 1 exactly at the level 1 threshold", () => {
    expect(getWageLevel(60000, thresholds)).toBe(1);
  });

  it("returns level 1 just below the level 2 threshold", () => {
    expect(getWageLevel(74999, thresholds)).toBe(1);
  });

  it("returns level 2 exactly at the level 2 threshold", () => {
    expect(getWageLevel(75000, thresholds)).toBe(2);
  });

  it("returns level 3 exactly at the level 3 threshold", () => {
    expect(getWageLevel(90000, thresholds)).toBe(3);
  });

  it("returns level 4 exactly at the level 4 threshold", () => {
    expect(getWageLevel(110000, thresholds)).toBe(4);
  });

  it("returns level 4 for a salary far above the top threshold", () => {
    expect(getWageLevel(500000, thresholds)).toBe(4);
  });

  it("handles a county with only partial threshold data (e.g. missing level 4)", () => {
    const partial = { ...thresholds, level4_wage: null };
    expect(getWageLevel(200000, partial)).toBe(3);
  });
});

describe("getGapToNextLevel", () => {
  it("returns null at level 4 (no next level)", () => {
    expect(getGapToNextLevel(110000, thresholds)).toBeNull();
  });

  it("returns null when there is no data", () => {
    expect(getGapToNextLevel(50000, noData)).toBeNull();
  });

  it("computes the dollar and percent gap from below-level-1 to level 1", () => {
    const gap = getGapToNextLevel(50000, thresholds);
    expect(gap).not.toBeNull();
    expect(gap?.nextLevel).toBe(1);
    expect(gap?.dollarGap).toBe(10000);
    expect(gap?.percentGap).toBeCloseTo(20, 5);
  });

  it("computes the gap from level 2 to level 3", () => {
    const gap = getGapToNextLevel(80000, thresholds);
    expect(gap?.nextLevel).toBe(3);
    expect(gap?.dollarGap).toBe(10000);
  });

  it("returns null when the next threshold is missing (partial data)", () => {
    const partial = { ...thresholds, level3_wage: null };
    expect(getGapToNextLevel(75000, partial)).toBeNull();
  });
});
