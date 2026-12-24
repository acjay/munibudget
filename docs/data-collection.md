# NJ municipal finance: data collection instructions

> 🤖 **Agent-written.** This document was written by an AI agent.

## Your task

You are collecting public data for a project that explains New Jersey town finances to residents, and lets them compare towns fairly. It starts with Metuchen (Middlesex County). The questions the data must answer:

1. **How much can each town raise?** Its taxable property per resident, and what kind it is: homes, apartments, commercial, industrial.
2. **What does it spend, and on what?** That includes the town government, schools, the county, fire districts and libraries. Grant-funded spending is kept separate from spending paid for by local taxes.
3. **Where does the money come from?** Property tax by class of property, state aid, grants, PILOTs and fees.
4. **What do residents get for it?** School outcomes first, other services where they can be measured.

Collect raw files, record where each came from, and turn them into tidy tables (schemas below). **Do not build visualizations.** Do not go past the scope in "Where to stop".

## Ground rules

- **Never invent or estimate a number and present it as data.** If a figure can't be found, leave it blank and log the gap in `docs/gaps.md`: what's missing, where you looked, and how it could be obtained (e.g. an OPRA request to the town clerk).
- **Keep every raw file**, unchanged, under `data/raw/<source>/`. Record each one in `data/raw/manifest.csv`: `path, source, url, retrieved_at (ISO date), sha256, notes`.
- **Every tidy row cites its source.** Each row has a `source_file` (a path in the manifest) and, where it makes sense, a `source_locator` (the sheet, page or line).
- **Prefer statewide bulk files to per-town documents.** Many sources below cover all of New Jersey's 564 municipalities in one file. Download those whole and keep every town; filter later. The town order below matters only for work done one town at a time (budgets, audits, who provides which service).
- **URLs below are starting points written from memory. Check them.** Agencies reorganize their sites. If a page has moved, find the current one and note it in `docs/sources.md`.
- **Years:** the target is **2016 through the latest available (2026)**, with **2020–2026 as the minimum**. Most NJ towns budget by calendar year; note any that don't.
- **Identify towns by the state's 4-digit municipal code** (county code + town code). Middlesex is county 12. Also record each town's Census place code (FIPS county subdivision) so the two can be joined. Check the codes against an official list; don't trust the table below blindly.

## Town priority

The project grows outward in tiers. **This assignment covers statewide data plus Tier 1 only** (see "Where to stop"). The later tiers are listed so you can lay things out to fit them.

### Tier 1: start here (Middlesex, around Metuchen)

| Town                     | Expected state code (verify) | Notes                                                                                       |
| ------------------------ | ---------------------------- | ------------------------------------------------------------------------------------------- |
| Metuchen Borough         | 1210                         | The home town. Do it first and most thoroughly.                                             |
| Edison Township          | 1205                         | Surrounds Metuchen. Has fire districts.                                                     |
| Woodbridge Township      | 1225                         | Has several separate fire districts. Large commercial and industrial base.                  |
| Highland Park Borough    | 1207                         | Small, dense, many renters.                                                                 |
| South Plainfield Borough | 1222                         | The town residents compare Metuchen to (it has open park bathrooms). Large industrial base. |
| Piscataway Township      | 1217                         |                                                                                             |

### Tier 2: the rest of Middlesex County

First Carteret (1201); then the southern part of the county: Cranbury (1202), Plainsboro (1218), South Brunswick (1221), East Brunswick (1204), Monroe (1213); then the rest: Dunellen, Helmetta, Jamesburg, Old Bridge, Middlesex Borough, Milltown, New Brunswick, North Brunswick, Perth Amboy, Sayreville, South Amboy, South River, Spotswood.

### Tier 3: affluent north-central New Jersey peers

Westfield, Cranford, Summit, Bridgewater, Scotch Plains, New Providence, Berkeley Heights, Millburn, Livingston, Maplewood, South Orange, Montclair, Glen Ridge, Chatham Borough and Township, Madison, Ridgewood, Princeton, West Windsor.

### Tier 4: suburban South Jersey

Haddonfield, Moorestown, Cherry Hill, Voorhees, Haddon Heights, Collingswood, Mount Laurel, Evesham (Marlton), Medford, Harrison Township (Gloucester County, Mullica Hill), Washington Township (Gloucester County).

### Tier 5: all other municipalities, except Tier 6

### Tier 6, last: shore and tourist towns

Pick these out by a rule, not by hand: towns where ACS housing units "for seasonal, recreational, or occasional use" are more than 20% of all units. Also include any whose budget gets a large share of its revenue from beach fees or similar tourist revenue. Record the rule and the resulting list in `docs/tiers.md`.

## Sources to collect

### A. Statewide and state-level (collect first, all towns)

1. **Abstract of Ratables:** NJ Division of Taxation, Local Property Tax (start at `https://www.nj.gov/treasury/taxation/lpt/`); the county tax boards publish it too. For each town and year, collect assessed value and the number of parcels by property class:
   - 1 vacant land;
   - 2 residential (1–4 family);
   - 3A/3B farm;
   - 4A commercial;
   - 4B industrial;
   - 4C apartments (5+ units);
   - 15 exempt, by subclass;
   - plus net valuation taxable, equalization ratio, equalized valuation, and the general and effective tax rates.

   This is the most important source in the project. In New Jersey every class of property in a town pays the same rate, so each class's share of assessed value is its share of the tax levy.

2. **Tax rates and levies by component:** Division of Taxation and DCA Division of Local Government Services (DLGS), `https://www.nj.gov/dca/divisions/dlgs/`, property tax pages. Collect the rate and levy of each piece:
   - county;
   - county open space;
   - local school;
   - regional school;
   - municipal;
   - municipal library;
   - municipal open space;
   - fire districts.
3. **Average residential tax bill** by town and year (DLGS publishes this table each year).
4. **Parcel-level property data (MOD-IV):** NJ Geographic Information Network (NJGIN) open data, "Parcels and MOD-IV Composite". Use it to count **apartment units** in class 4C properties and dwellings in class 2, so tax per apartment unit can be estimated. If the statewide file is too large, extract Tier 1 towns only and note that.
5. **Municipal state aid:** CMPTRA (the main municipal aid program) and Energy Receipts Tax aid by town and year. They appear as revenue lines in each budget; DLGS may also publish tables. Also collect any **Transitional Aid** or other discretionary aid.
6. **Property tax relief paid to residents:** ANCHOR, Senior Freeze, Stay NJ (NJ Treasury). Collect totals by town if published; if only statewide, collect statewide totals and log the gap. These lower what households actually pay, net.
7. **School funding formula:** NJ Department of Education State Aid (`https://www.nj.gov/education/stateaid/`). For each district and year, collect:
   - adequacy budget;
   - local fair share;
   - equalization aid and total state aid;
   - actual local tax levy.

   Local fair share against the actual levy shows whether a town taxes itself for schools more or less than the state expects.

8. **Taxpayers' Guide to Education Spending:** NJ Department of Education (`https://www.nj.gov/education/guide/`). Collect per-pupil cost by category, enrollment, staffing ratios, salaries, and the peer group the state puts each district in. Download the full data files, not just the web pages.
9. **School Performance Reports:** NJ Department of Education (`https://rc.doe.state.nj.us/`), downloadable databases. Collect:
   - state test proficiency by subject and grade band;
   - graduation rates;
   - SAT/ACT participation and scores;
   - AP/IB participation;
   - chronic absenteeism;
   - student/teacher ratio;
   - enrollment by student group (economically disadvantaged, English learners, special education).
10. **Census, American Community Survey 5-year estimates** (Census API, geography county subdivision, state 34). For each town and year, collect:
    - population;
    - households;
    - median household income;
    - owner- and renter-occupied units;
    - units in structure (1, 2–4, 5+);
    - median gross rent;
    - median home value;
    - seasonal units;
    - land area (from the Census gazetteer files).
11. **State totals and averages for context:** the statewide average residential tax bill, total property tax levy by component, total municipal state aid, and total school aid, by year.
12. **NJ Data Book** (Rutgers, `https://njdatabook.rutgers.edu/`). Check what municipal finance series it already has and whether it allows bulk download. Use it to cross-check, not as the main source where the original is available.

### B. Per town (Tier 1 only for now)

1. **Adopted municipal budget for each year.** Get the state-format budget (the DLGS form, often an Excel file filed with the state, and a PDF on the town's website), plus the "User-Friendly Budget" summary. Sources: the town website, DLGS budget filings, or an OPRA request.
2. **Annual Financial Statement:** actual revenues and spending for each year (on the town website or from DLGS).
3. **Annual audit report** ("Report of Audit"): the town website, or the state's audit filings.
4. **Annual Debt Statement** and **capital budget / capital improvement program** (usually inside the budget).
5. **Bond offering documents** from MSRB EMMA (`https://emma.msrb.org/`). Search by issuer for the town and its school district. These often contain neat summaries of the tax base, largest taxpayers, debt and collection rates.
6. **School district budget and User-Friendly Budget summary** (district website and the Department of Education), with the school district's own Annual Comprehensive Financial Report (audit).
7. **Fire district budgets** where the town has fire districts (Edison, Woodbridge). Woodbridge has several; collect each one.
8. **County budget and how its levy is split among towns** (Middlesex County). The split is by equalized value; get the county's table if published.
9. **PILOTs and long-term tax exemptions.** PILOTs are payments developers make instead of property tax. Collect:
   - PILOT revenue lines from the budget or Annual Financial Statement;
   - the list of tax exemption agreements and the properties they cover, if the town publishes it;
   - what share of the PILOT goes to the county.

   Most of a PILOT stays with the town; schools get none of it.

10. **Who provides each service.** Write a sheet for each town (`service_providers.csv`) answering, with a source for each:
    - who provides police, fire, EMS, library, garbage and recycling, water, sewer and parks/recreation (the town, a fire district, the county, a utility authority, a private company, a shared-service agreement with another town, volunteers);
    - whether those are paid from the general budget, a separate tax or a separate utility budget;
    - for schools: K–12 district, regional district, or sending high schoolers to another district.

    Without this sheet, towns' spending can't be compared fairly.

11. **Park facilities, for the bathroom question:** for each Tier 1 town, which parks have restrooms, and whether they are open to the public and when. Use the town's website, recreation department pages, and budget lines for park maintenance staff. Write down exactly what each source says.
12. **Optional, if easy:** budgeted staff counts by department (some budgets list them); crime figures from the NJ State Police Uniform Crime Reports; library statistics from the NJ State Library.

## Output layout

Put everything in this repository (acjay/munibudget), at these paths:

```
data/raw/<source>/...          # untouched downloads
data/raw/manifest.csv
data/tidy/*.csv                # tables below
docs/sources.md                # each source: what it is, URL, years covered, known quirks
docs/gaps.md                   # what's missing and how to get it
docs/tiers.md                  # town tiers, codes, and the shore-town rule
docs/report.md                 # what you did and found (see "Where to stop")
scripts/                       # every download and parsing script, re-runnable
```

Write scripts so they can be run again for later tiers, with the town list as an input. Use only Node's standard library and Playwright, if you write JavaScript. Python with pandas/openpyxl is also fine for parsing Excel files.

## Tidy tables

Long format: one value per row. All money in whole US dollars, nominal (no inflation adjustment). Every table has `source_file` and `source_locator` columns.

| Table                       | Columns                                                                                                                                                             |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `municipalities.csv`        | `muni_code, census_geoid, name, county, form (borough/township/city/town/village), land_area_sq_mi, tier`                                                           |
| `ratables.csv`              | `muni_code, year, property_class, parcel_count, assessed_value` (plus rows for `net_taxable`, `equalized_value`, `equalization_ratio`)                              |
| `tax_levies.csv`            | `muni_code, year, component (county, county_open_space, local_school, regional_school, municipal, library, municipal_open_space, fire_district:<name>), rate, levy` |
| `avg_residential_bill.csv`  | `muni_code, year, avg_assessed_value, avg_tax_bill`                                                                                                                 |
| `housing_units_parcels.csv` | `muni_code, year, property_class, parcels, dwelling_units`                                                                                                          |
| `muni_revenues.csv`         | `muni_code, year, basis (budget/actual), line_label (as printed), category, amount`                                                                                 |
| `muni_appropriations.csv`   | `muni_code, year, basis, line_label, function, object (salaries/other), caps (inside/outside), is_grant_offset (true/false), amount`                                |
| `debt.csv`                  | `muni_code, entity (municipal/school/utility/fire), year, gross_debt, net_debt, statutory_limit_pct, annual_debt_service`                                           |
| `pilots.csv`                | `muni_code, year, project_or_property, amount, county_share`                                                                                                        |
| `school_districts.csv`      | `district_code, name, grades, member_munis, county`                                                                                                                 |
| `school_finance.csv`        | `district_code, year, measure, value` (adequacy budget, local fair share, state aid by type, tax levy, budget per pupil by category, enrollment)                    |
| `school_outcomes.csv`       | `district_code, year, measure, student_group, value`                                                                                                                |
| `demographics.csv`          | `muni_code, acs_period (e.g. 2019-2023), measure, estimate, margin_of_error`                                                                                        |
| `service_providers.csv`     | `muni_code, service, provider_type, provider_name, funded_by, source_file, notes`                                                                                   |
| `park_restrooms.csv`        | `muni_code, park, has_restroom, public_access, hours_or_season, as_of_date, source_file`                                                                            |
| `state_context.csv`         | `year, measure, value`                                                                                                                                              |

### Spending and revenue categories

New Jersey budgets use standard line items set by the state, so map them as follows.

**Spending (`function`):**

- general government;
- public safety, split into police, fire, EMS and other;
- public works, split into streets and roads, sanitation, buildings and grounds;
- health and human services;
- parks and recreation;
- library;
- utilities (electricity, gas, water, telephone);
- insurance (with group health shown separately);
- pension and Social Security;
- debt service;
- capital improvement fund;
- reserve for uncollected taxes;
- shared-service payments to other towns;
- grant-funded programs;
- other.

**Revenue (`category`):**

- surplus used;
- local revenues (fees, permits, fines, interest), with beach or parking fees separated out where large;
- state aid, split into CMPTRA, Energy Receipts Tax and other;
- grants (Chapter 159 items, listed under "Public and Private Programs Offset by Revenues" with a matching appropriation);
- PILOTs;
- the town's share of property tax;
- other.

Keep the printed line label beside the mapping so it can be redone. Record the mapping in `docs/category-mapping.md`.

## Checks before you finish

- In `ratables.csv`, the classes add up to net taxable value. Each town's rate × net taxable value ≈ total levy, within 1%.
- The levy components in `tax_levies.csv` add up to the total levy, and their rates add up to the general tax rate.
- Each budget's revenues equal its appropriations. The "amount to be raised by taxation" in the budget matches the municipal levy.
- Total grant appropriations equal grant revenues, or the difference is explained.
- Spot-check at least five figures per Tier 1 town against the original document by hand, and list them in the report.
- The 4-digit codes, Census codes and school district codes all join without orphans.

## Where to stop

Finish the statewide downloads (section A) and the per-town work (section B) for **Tier 1 only**. Then stop and write `docs/report.md`:

- what was collected, per source and per town, with the years covered;
- the gaps, and what would fill each one;
- anything that makes towns hard to compare (fire districts, shared services, regional schools, utilities, revaluation years, PILOTs);
- your read of the first question: for the six Tier 1 towns, equalized value per resident and the share of value that is class 4A/4B (commercial and industrial) vs. class 4C (apartments) vs. class 2 (homes). State only what the data shows.
- an estimate, per source, of how long Tiers 2–4 would take.

Don't start Tier 2 until the report has been reviewed.
