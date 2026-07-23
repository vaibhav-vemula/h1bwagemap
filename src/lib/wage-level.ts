import type { WageLevel, WageLevelRow } from "./types";

export interface WageThresholds {
  level1_wage: number | null;
  level2_wage: number | null;
  level3_wage: number | null;
  level4_wage: number | null;
}

/**
 * Determines the highest DOL wage level a salary qualifies for, given a
 * county+occupation's four annualized thresholds.
 *
 * Returns null when there's no usable threshold data at all (matches the
 * spec's "No data" map state) rather than guessing a level.
 */
export function getWageLevel(
  salary: number,
  thresholds: WageThresholds,
): WageLevel | null {
  const { level1_wage, level2_wage, level3_wage, level4_wage } = thresholds;

  if (
    level1_wage == null &&
    level2_wage == null &&
    level3_wage == null &&
    level4_wage == null
  ) {
    return null;
  }

  if (level4_wage != null && salary >= level4_wage) return 4;
  if (level3_wage != null && salary >= level3_wage) return 3;
  if (level2_wage != null && salary >= level2_wage) return 2;
  if (level1_wage != null && salary >= level1_wage) return 1;
  return "below-level-1";
}

/** Gap (dollar amount and percent) from a salary to the next wage level up. Null if already at Level 4 or no data. */
export function getGapToNextLevel(
  salary: number,
  thresholds: WageThresholds,
): { nextLevel: WageLevel; dollarGap: number; percentGap: number } | null {
  const currentLevel = getWageLevel(salary, thresholds);
  if (currentLevel === null || currentLevel === 4) return null;

  const nextThreshold =
    currentLevel === "below-level-1"
      ? thresholds.level1_wage
      : currentLevel === 1
        ? thresholds.level2_wage
        : currentLevel === 2
          ? thresholds.level3_wage
          : thresholds.level4_wage;

  if (nextThreshold == null) return null;

  const nextLevel: WageLevel =
    currentLevel === "below-level-1" ? 1 : ((currentLevel + 1) as WageLevel);

  const dollarGap = nextThreshold - salary;
  const percentGap = (dollarGap / salary) * 100;

  return { nextLevel, dollarGap, percentGap };
}

export function wageLevelRowToThresholds(row: WageLevelRow): WageThresholds {
  return {
    level1_wage: row.level1_wage,
    level2_wage: row.level2_wage,
    level3_wage: row.level3_wage,
    level4_wage: row.level4_wage,
  };
}
