-- Wage level thresholds, stored at their natural OFLC "area" grain (an area
-- is a metro/nonmetro OES geography, ~6 counties on average) rather than
-- exploded per county. Exploding to county grain at storage time would
-- multiply ~449K area+occupation rows into ~2.8M rows for no query benefit
-- and risks exceeding free-tier DB storage; joining at query time via the
-- `wage_levels` view below is just as fast (indexed) and keeps storage lean.
-- Source: OFLC Prevailing Wage / OES data (https://flag.dol.gov/wage-data/wage-data-downloads).
create table if not exists area_wage_levels (
  area_code text not null,
  soc_code text not null,
  soc_title text not null,
  wage_year text not null,
  level1_wage numeric,
  level2_wage numeric,
  level3_wage numeric,
  level4_wage numeric,
  primary key (area_code, soc_code, wage_year)
);

create index if not exists area_wage_levels_soc_idx on area_wage_levels (soc_code, wage_year);

-- Area -> county fan-out, from OFLC's own Geography.csv (no separate BLS/Census MSA crosswalk needed).
create table if not exists area_counties (
  area_code text not null,
  county_fips text not null,
  state text not null,
  primary key (area_code, county_fips)
);

create index if not exists area_counties_county_idx on area_counties (county_fips);

-- Query-facing view: exposes exactly the county-level shape the app queries
-- against (county_fips, state, soc_code, soc_title, wage_year, level1..4),
-- computed via an indexed join rather than stored redundantly.
create or replace view wage_levels as
select
  ac.county_fips,
  ac.state,
  awl.soc_code,
  awl.soc_title,
  awl.wage_year,
  awl.level1_wage,
  awl.level2_wage,
  awl.level3_wage,
  awl.level4_wage
from area_wage_levels awl
join area_counties ac on ac.area_code = awl.area_code;

-- H-1B LCA filings, one row per filing (primary worksite only in v1).
-- Source: OFLC LCA disclosure data (https://www.dol.gov/agencies/eta/foreign-labor/performance).
create table if not exists lca_filings (
  case_number text primary key,
  employer_name text not null,
  worksite_county_fips text,
  soc_code text not null,
  wage_offered numeric,
  wage_unit text,
  filing_year text not null,
  case_status text
);

create index if not exists lca_filings_county_soc_idx on lca_filings (worksite_county_fips, soc_code);

-- Read-only public app: allow anonymous SELECT, writes only via service_role (pipeline scripts).
alter table area_wage_levels enable row level security;
alter table area_counties enable row level security;
alter table lca_filings enable row level security;

create policy "Public read access" on area_wage_levels for select using (true);
create policy "Public read access" on area_counties for select using (true);
create policy "Public read access" on lca_filings for select using (true);
