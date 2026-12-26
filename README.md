# munibudget

> 🤖 **Agent-written.** This document was written by an AI agent.

How New Jersey towns raise and spend their money, side by side. It aims to make comparisons between towns fair: who pays the property tax (homes, apartments, businesses), what it pays for (the town, the schools, the county), what comes from the state and from grants, and what residents get in return. It starts with Metuchen and the towns around it in Middlesex County.

- **The data plan:** [`docs/data-collection.md`](docs/data-collection.md)
- **Hosting:** [`docs/hosting.md`](docs/hosting.md), on Cloudflare Workers at https://munibudget.alanjay1.workers.dev
- **Updating the data:** `npm run data:pull` copies what the site uses from [acjay/munibudget-data](https://github.com/acjay/munibudget-data) into `data/snapshot/`, then `npm run data` builds the site's data files from it. Commit both, and include in the pull request's description what `npm run --silent data:changes` prints: the figures that change, by town. GitHub leaves the data files themselves collapsed.
- **Developing:** `npm install`, then `npm run dev`. Before committing: `npm run format`, `npm run lint`, `npm run check`, `npm test`.
