#!/usr/bin/env node
/**
 * An accessibility scan of a whole built site with axe-core
 * (https://github.com/dequelabs/axe-core): every prerendered page, at a
 * desktop width in light mode and a phone width in dark mode, against the
 * WCAG 2.1 AA and best-practice rules.
 *
 *   node axe.cjs --dist dist --base http://localhost:4331
 *
 * It needs the `axe-core` package installed in the current directory (run
 * `npm install axe-core` in the scratchpad first), and the build served at
 * `--base`. It finds the pages from the `index.html` files in `--dist`.
 *
 * Prints, for each rule that fails, how many elements fail it on how many
 * pages and in which modes, with a few examples. Exits with an error if any
 * rule fails.
 */

const fs = require('fs')
const path = require('path')
const { chromium } = require('playwright')

/** The modes each page is scanned in: a viewport width and a color scheme. */
const MODES = [
  { width: 1280, colorScheme: 'light' },
  { width: 390, colorScheme: 'dark' },
]

/** The axe-core rule tags to run. */
const RULE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']

/** How many example elements to print for each failing rule. */
const EXAMPLES_PER_RULE = 4

/** The command-line options, as a map from name to value. */
function parseArguments(argv) {
  const options = {}
  for (let index = 0; index < argv.length; index += 2) {
    options[argv[index].replace(/^--/, '')] = argv[index + 1]
  }

  return options
}

/** The address path of every `index.html` under the build folder, e.g. `/` and `/about/`. */
function pagePaths(root) {
  const paths = []
  const walk = (folder) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name)
      if (entry.isDirectory()) {
        walk(full)
      } else if (entry.name === 'index.html') {
        const relative = path.relative(root, folder).split(path.sep).join('/')
        paths.push(relative ? `/${relative}/` : '/')
      }
    }
  }

  walk(root)

  return paths.sort()
}

;(async () => {
  const options = parseArguments(process.argv.slice(2))
  const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js', { paths: [process.cwd()] }), 'utf8')
  const paths = pagePaths(path.resolve(options.dist ?? 'dist'))
  const failuresByRule = new Map()
  const browser = await chromium.launch()

  for (const mode of MODES) {
    const page = await browser.newPage({ viewport: { width: mode.width, height: 900 }, colorScheme: mode.colorScheme })
    for (const pagePath of paths) {
      await page.goto(options.base + pagePath, { waitUntil: 'networkidle' })
      await page.addScriptTag({ content: axeSource })
      const violations = await page.evaluate(async (tags) => {
        const results = await window.axe.run({ runOnly: tags })

        return results.violations.map((violation) => ({
          key: `${violation.id} [${violation.impact}] ${violation.help}`,
          targets: violation.nodes.map((node) => node.target.join(' ')),
        }))
      }, RULE_TAGS)

      for (const violation of violations) {
        if (!failuresByRule.has(violation.key)) {
          failuresByRule.set(violation.key, { pages: new Set(), modes: new Set(), elementCount: 0, examples: [] })
        }

        const failure = failuresByRule.get(violation.key)
        failure.pages.add(pagePath)
        failure.modes.add(`${mode.width}px ${mode.colorScheme}`)
        failure.elementCount += violation.targets.length
        for (const target of violation.targets) {
          if (failure.examples.length < EXAMPLES_PER_RULE) {
            failure.examples.push(`${pagePath}  ${target}`)
          }
        }
      }
    }

    await page.close()
  }

  await browser.close()

  console.log(`${paths.length} pages scanned in ${MODES.length} modes; ${failuresByRule.size} rules fail`)
  for (const [key, failure] of failuresByRule) {
    console.log(
      `\n${key}\n  ${failure.elementCount} elements on ${failure.pages.size} pages (${[...failure.modes].join(', ')})`,
    )
    for (const example of failure.examples) {
      console.log(`  e.g. ${example}`)
    }
  }

  process.exitCode = failuresByRule.size > 0 ? 1 : 0
})()
