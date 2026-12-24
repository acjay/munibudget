/**
 * The page for one town's finances, with a picker for the towns collected so far. It is built to be
 * relatable: it leads with the town's budget seen from a single resident, then shows the rest. In
 * order:
 *
 * 1. The opening: the town, its county, its population, and the budgets of its schools, its town
 *    government and its share of the county.
 * 2. What all three spend for each resident: a flow from where the money comes from, through the
 *    schools, the town and the county, to what each pays for.
 * 3. Residential property taxes: the shares paid on homes and on apartment buildings, next to where
 *    residents live.
 * 4. Where the property tax goes: the schools, the town, the county and the library.
 * 5. Inside the town's budget: every category of its revenues and spending, per resident.
 * 6. Measures for comparing towns: tax base per resident, and debt.
 * 7. What a new cost would come to on the average home's bill.
 * 8. Where the figures came from, and what is missing.
 *
 * The chosen town is kept in the address (`?town=metuchen`), so a link opens the same town.
 */

import { useEffect, useId, useState, type ReactElement } from 'react';

import { formatMoneyCompact } from './budget/labels.ts';
import { parseTowns, type TownFacts } from './data/townFacts.ts';
import townsJson from './data/towns.json';
import { CostCalculator } from './sections/CostCalculator.tsx';
import { Measures } from './sections/Measures.tsx';
import { PerResident } from './sections/PerResident.tsx';
import { PropertyTax } from './sections/PropertyTax.tsx';
import { ResidentialTaxes } from './sections/ResidentialTaxes.tsx';
import { Sources } from './sections/Sources.tsx';
import { TownBudget } from './sections/TownBudget.tsx';

/** Every town collected so far, checked when the page loads, sorted by name. */
const TOWNS = parseTowns(townsJson);

/** The town the page opens on when the address names none. */
const DEFAULT_TOWN_KEY = 'metuchen';

/** The query parameter that names the chosen town. */
const TOWN_PARAMETER = 'town';

/** The town the address names, or the default town if it names none or one that is not collected. */
function townFromAddress(): TownFacts {
  const key = new URLSearchParams(window.location.search).get(TOWN_PARAMETER) ?? DEFAULT_TOWN_KEY;

  return TOWNS.find((town) => town.key === key) ?? TOWNS.find((town) => town.key === DEFAULT_TOWN_KEY) ?? TOWNS[0];
}

function App(): ReactElement {
  const pickerId = useId();
  const [facts, setFacts] = useState(townFromAddress);

  // Keep the address in step with the chosen town, so the page can be linked to and reloaded.
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set(TOWN_PARAMETER, facts.key);
    window.history.replaceState(null, '', url);
    document.title = `${facts.place}: munibudget`;
  }, [facts]);

  function handleTownChange(key: string): void {
    const town = TOWNS.find((candidate) => candidate.key === key);
    if (town) {
      setFacts(town);
    }
  }

  return (
    <main className="viz-root">
      <p className="draft-banner" role="note">
        <strong>Draft.</strong> These are real figures from a first collection of records. Each section names its years
        and sources, and parts not collected yet are marked.
      </p>

      <header>
        <div className="header-row">
          <p className="eyebrow">munibudget</p>
          <div className="town-picker">
            <label htmlFor={pickerId}>Town</label>
            <select id={pickerId} value={facts.key} onChange={(event) => handleTownChange(event.target.value)}>
              {TOWNS.map((town) => (
                <option key={town.key} value={town.key}>
                  {town.place}
                </option>
              ))}
            </select>
          </div>
        </div>
        <h1>{facts.place}</h1>
        <p className="lede opening">
          {facts.place} is a {facts.kind} in {facts.county} County, with{' '}
          {facts.population.value.toLocaleString('en-US')} residents. Its school district’s budget for{' '}
          {facts.schools.schoolYear} is {formatMoneyCompact(facts.schools.total)}
          {facts.budget
            ? `, the town’s budget for ${facts.budget.year} is ${formatMoneyCompact(facts.budget.total)}`
            : ', the town’s budget is not collected yet'}
          , and its share of {facts.county} County’s taxes in {facts.levy.year} is{' '}
          {formatMoneyCompact(facts.levy.county)}. Here is what all of that looks like from the perspective of a single
          resident.
        </p>
      </header>

      {/* Each town's sections start fresh, so a switch shows nothing left over from the last town. */}
      <div key={facts.key}>
        <PerResident facts={facts} />
        <ResidentialTaxes facts={facts} />
        <PropertyTax facts={facts} />
        <TownBudget facts={facts} />
        <Measures facts={facts} />

        <section>
          <h2>What would it cost me?</h2>
          <p className="lede">
            Enter what something would cost the town each year, such as staffing the park restrooms, to see what it
            comes to on the average home’s bill.
          </p>
          <CostCalculator averageHomeShare={facts.typicalHome.shareOfLevy} year={facts.typicalHome.year} />
        </section>

        <Sources facts={facts} />
      </div>
    </main>
  );
}

export default App;
