import { z } from "zod";

export const wageLevelRowSchema = z.object({
  county_fips: z.string().length(5),
  state: z.string().length(2),
  soc_code: z.string().min(1),
  soc_title: z.string().min(1),
  wage_year: z.string().min(1),
  level1_wage: z.number().nullable(),
  level2_wage: z.number().nullable(),
  level3_wage: z.number().nullable(),
  level4_wage: z.number().nullable(),
});

export type WageLevelRowInput = z.infer<typeof wageLevelRowSchema>;

export const lcaFilingRowSchema = z.object({
  case_number: z.string().min(1),
  employer_name: z.string().min(1),
  worksite_county_fips: z.string().length(5).nullable(),
  soc_code: z.string().min(1),
  wage_offered: z.number().nullable(),
  wage_unit: z.string().nullable(),
  filing_year: z.string().min(1),
  case_status: z.string().nullable(),
});

export type LcaFilingRowInput = z.infer<typeof lcaFilingRowSchema>;
