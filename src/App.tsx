/**
 * The page for one town's finances, for now Metuchen. It shows the real figures collected so far,
 * each with its year and source, and marks what is not collected yet. In order:
 *
 * 1. The flow diagram of all the town's money per resident, as a preview with made-up numbers until
 *    the data it needs is collected.
 * 2. The average home's tax bill, and the tax rate on assessed and on market value.
 * 3. Who pays the property tax: homes, apartments, businesses.
 * 4. The town's own budget, and how much of it property tax on housing pays.
 * 5. Measures for comparing towns: tax base per resident, and debt.
 * 6. What a new cost would come to on the average home's bill.
 * 7. Where the figures came from, and what is missing.
 */

import type { ReactElement } from 'react';

import { averageHomeShareOfLevy } from './budget/townFigures.ts';
import { MOCK_METUCHEN } from './data/mock/metuchen.ts';
import { parseTownFacts } from './data/townFacts.ts';
import metuchenSummary from './data/towns/metuchen.json';
import { CostCalculator } from './sections/CostCalculator.tsx';
import { FlowPreview } from './sections/FlowPreview.tsx';
import { Measures } from './sections/Measures.tsx';
import { Sources } from './sections/Sources.tsx';
import { TaxBill } from './sections/TaxBill.tsx';
import { TownBudget } from './sections/TownBudget.tsx';
import { WhoPays } from './sections/WhoPays.tsx';

/** Metuchen's collected figures, checked when the page loads. */
const METUCHEN = parseTownFacts(metuchenSummary);

function App(): ReactElement {
  const facts = METUCHEN;

  return (
    <main className="viz-root">
      <p className="draft-banner" role="note">
        <strong>Draft.</strong> These are real figures from a first, partial collection of records. Each section names
        its year and source, and parts not collected yet are marked.
      </p>

      <header>
        <p className="eyebrow">munibudget</p>
        <h1>{facts.townName}</h1>
        <p className="subtitle">
          {facts.county} County · {facts.population.value.toLocaleString('en-US')} residents ({facts.population.source},{' '}
          {facts.population.years})
        </p>
      </header>

      <FlowPreview town={MOCK_METUCHEN} shapedLike={facts.townName} />
      <TaxBill facts={facts} />
      <WhoPays facts={facts} />
      <TownBudget facts={facts} />
      <Measures facts={facts} />

      <section>
        <h2>What would it cost me?</h2>
        <p className="lede">
          Enter what something would cost the town each year, such as staffing the park restrooms, to see what it comes
          to on the average home’s bill.
        </p>
        <CostCalculator averageHomeShare={averageHomeShareOfLevy(facts)} year={facts.typicalHome.year} />
      </section>

      <Sources facts={facts} />
    </main>
  );
}

export default App;
