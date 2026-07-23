# H1B Wage Level Explorer — Design Spec

Date: 2026-07-22
Status: Approved for planning

## Summary

An interactive web tool that helps H1B visa applicants and employers understand
prevailing wage classifications across US counties. Users enter a salary and
occupation and see, on a color-coded map, which Department of Labor wage
level (1–4) that salary reaches in every US county, how far a salary is from
the next wage level, and which employers are actively filing H1B petitions
(LCAs) for that occupation in a given county.

This improves on the reference site (https://h1b-wage-levels-2026.vercel.app/)
by adding: broader occupation search (SOC code lookup, not just free text),
a more polished visual design, and a new "sponsor insights" feature showing
real employer filing activity — none of which the original has.

## Goals (v1)

1. Wage level lookup: salary + occupation → color-coded US county map of wage
   levels, with hover-for-detail thresholds.
2. Next-level comparison: given a county (or two counties) and a salary, show
   the dollar/percent gap to the next wage level.
3. Sponsor insights: for a selected county + occupation, show the employers
   who filed LCAs there, ranked by filing count, with offered wage ranges.
4. Search: county/state dropdown with type-ahead; occupation search by title
   or SOC code.

## Non-goals (v1)

- User accounts, saved searches, or offer comparison tools tied to a
  personal profile.
- USCIS approval/denial rate data (separate dataset; considered a fast-follow,
  not v1).
- Multi-year wage trend charts (v1 covers the current wage year only:
  July 2025–June 2026 OFLC data).
- Geographic scope beyond the 50 states (no territories) for v1.

## Architecture

- **Frontend:** Next.js 14 (App Router), TypeScript, Tailwind CSS. Deployed
  on Vercel.
- **Data store:** Supabase Postgres. Chosen over static JSON because the LCA
  filings dataset (~600k+ rows/year) needs indexed, filtered queries
  (by county + SOC code) that don't fit comfortably in static files, and
  because Supabase pairs cleanly with a Vercel-hosted Next.js app.
- **Data pipeline:** A standalone script (run manually, then on a yearly
  cadence when new OFLC data is published) that:
  1. Downloads OFLC OES wage data (prevailing wage levels by county + SOC
     code) and OFLC LCA disclosure files for the current wage year.
  2. Normalizes county identifiers to FIPS codes and occupation identifiers
     to SOC codes.
  3. Validates the cleaned data (see Testing below).
  4. Bulk-loads it into Supabase.
  This pipeline is not part of the request path — the app only ever reads
  from Supabase.
- **Map rendering:** `react-simple-maps` with a US counties TopoJSON,
  rendered and colored entirely client-side from query results. No external
  map API or API key required, which keeps the app free to run at any
  traffic level. Rejected alternatives: Mapbox GL/deck.gl (adds cost and a
  dependency for basemap detail this app doesn't need); static per-state
  map images (loses the hover-for-detail interaction that's central to the
  product).

## Data model

### `wage_levels`
| column | type | notes |
|---|---|---|
| county_fips | text | 5-digit FIPS code |
| state | text | 2-letter state code |
| soc_code | text | e.g. "15-1252" |
| soc_title | text | e.g. "Software Developers" |
| wage_year | text | e.g. "2025-2026" |
| level1_wage | numeric | annualized |
| level2_wage | numeric | annualized |
| level3_wage | numeric | annualized |
| level4_wage | numeric | annualized |

Primary key: `(county_fips, soc_code, wage_year)`. Indexed on `soc_code` for
map-wide queries (all counties, one occupation).

### `lca_filings`
| column | type | notes |
|---|---|---|
| employer_name | text | |
| worksite_county_fips | text | |
| soc_code | text | |
| wage_offered | numeric | |
| wage_unit | text | e.g. "Year", "Hour" |
| filing_year | text | |
| case_status | text | e.g. "Certified" |

Indexed on `(worksite_county_fips, soc_code)` for sponsor-panel lookups.

## Data flow

1. User selects an occupation (search by title or SOC code) and enters a
   salary.
2. Frontend queries `wage_levels` filtered by `soc_code`, returning rows for
   every county with data for that occupation.
3. The map colors each county by comparing the entered salary against that
   county's four thresholds (Level 4 / 3 / 2 / 1 / below Level 1). Counties
   with no row for that SOC code render as "No data" (gray), matching the
   original site's convention.
4. Selecting a county (from the map or the dropdown) plus the current
   occupation triggers a `lca_filings` query grouped by `employer_name`,
   ordered by filing count descending, for the sponsor insights panel.
5. The next-level comparison feature reuses the same `wage_levels` rows
   already fetched — no additional query — computing the dollar/percent gap
   from the entered salary to the next threshold up.

## Error handling

- No wage data for a county+SOC combination: rendered as gray "No data" on
  the map, not an error state.
- Occupation search with no matching SOC code: inline "no matching
  occupation" message under the search box.
- Supabase query failure (network/DB error): a dismissible error banner with
  a retry action; the rest of the UI stays interactive rather than crashing.
- Empty sponsor insights (no LCA filings for a county+SOC): panel shows
  "No filings found for this combination" rather than an empty table.

## Testing

- **Data pipeline:** validation pass before load — row counts within
  expected range, no null FIPS/SOC codes, spot-checks against known
  counties/occupations with published DOL thresholds.
- **Frontend unit tests:** salary → wage-level calculation logic (the
  highest-risk logic to get subtly wrong, e.g. off-by-one at threshold
  boundaries).
- **Frontend integration tests:** search/filter flow (occupation search →
  map update; county selection → sponsor panel update).
- Manual smoke test against a handful of counties with known, published DOL
  wage data before each data-pipeline refresh goes live.

## Open questions / follow-ups (post-v1)

- USCIS approval/denial rate overlay.
- Multi-year wage trend view.
- Cost-of-living adjustment tooling for offer comparison.
