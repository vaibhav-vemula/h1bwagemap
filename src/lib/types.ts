export interface WageLevelRow {
  county_fips: string;
  state: string;
  soc_code: string;
  soc_title: string;
  wage_year: string;
  level1_wage: number | null;
  level2_wage: number | null;
  level3_wage: number | null;
  level4_wage: number | null;
}

export interface LcaFilingRow {
  case_number: string;
  employer_name: string;
  worksite_county_fips: string | null;
  soc_code: string;
  wage_offered: number | null;
  wage_unit: string | null;
  filing_year: string;
  case_status: string | null;
}

export type WageLevel = 1 | 2 | 3 | 4 | "below-level-1";
