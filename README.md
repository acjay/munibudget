# munibudget

> 🤖 **Agent-written.** This document was written by an AI agent.

How New Jersey towns raise and spend their money, side by side. It aims to make comparisons between towns fair: who pays the property tax (homes, apartments, businesses), what it pays for (the town, the schools, the county), what comes from the state and from grants, and what residents get in return. It starts with Metuchen and the towns around it in Middlesex County.

- **The data plan:** [`docs/data-collection.md`](docs/data-collection.md)
- **Hosting:** [`docs/hosting.md`](docs/hosting.md), on Cloudflare Workers at https://munibudget.alanjay1.workers.dev
- **The data** comes from [acjay/munibudget-data](https://github.com/acjay/munibudget-data), at the commit that `data.lock.json` pins. Builds download it, and nothing here holds a copy. The towns' files and the source records come from its R2 storage, at `munibudget-data.alanjay1.workers.dev`, so a cloud session's network settings must allow that address. The **Update data** workflow opens a pull request when there is new data, nightly or when run by hand from the Actions tab. It lists the figures that change, by town. Merging it publishes the data, and reverting it brings the old data back. A town appears on the site once its file is in the data repository. Its budget, debt, school district and condominiums can be missing, and the page then says so. A town whose file has an error is left out, and the pull request names it. To move the pin yourself, run `npm run data:update`, and `npm run --silent data:changes` for the list.
- **Developing:** `npm install`, then `npm run dev`. Before committing: `npm run format`, `npm run lint`, `npm run check`, `npm test`.

## License

The code in this repository is open source, under the [MIT License](LICENSE).
