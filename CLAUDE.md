# Notes for AI agents

> 🤖 **Agent-written.** This document was written by an AI agent.

## What this project is

munibudget explains New Jersey towns' finances to residents, and lets them compare towns fairly: who pays the property tax (homes, apartments, businesses), what it pays for (the town, schools, the county), what comes from the state and from grants, and what residents get in return. It starts with Metuchen and the towns around it, and grows outward in tiers.

- **The data plan:** [`docs/data-collection.md`](docs/data-collection.md) lists the sources, the town tiers, the tables to produce, and the checks. Follow it when collecting data.
- **The data pipeline:** [`docs/data-pipeline.md`](docs/data-pipeline.md) is the plan for where data is stored (R2 and the `acjay/munibudget-data` repository), how every figure traces to its source, and how the fetch session and this repository's session work together.
- **Never invent figures.** Every number shown must trace to a source file. A missing figure stays blank and is logged.
- **Put a comma before the last item in a list** in the site’s text: "schools, town, and county". `NAME_LIST_FORMAT` (`src/nameList.ts`) does so for lists of names.

## Project settings

The shared workflow (below) refers to these.

- **Production URL:** `https://munibudget.info`
- **Preview URL:** `https://<branch>-munibudget.alanjay1.workers.dev`
- **Screenshots repository:** `acjay/munibudget-screenshots`
- **Default branch:** `main`
- **Build:** `npm run build` (writes `dist/`). **Serve a build:** `npx vite preview --outDir <dir> --port <port>`, after `npx vite build --outDir <dir>`
- **Format:** `npm run format` (check: `npm run format:check`). **Type-check:** `npm run check`. **Test:** `npm test`. **Lint:** `npm run lint`

## Shared workflow

This project follows the workflow shared across projects, from [acjay/devops](https://github.com/acjay/devops), copied into `.claude/` by its sync script:

@.claude/devops/WORKFLOW.md
