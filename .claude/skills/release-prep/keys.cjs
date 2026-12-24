#!/usr/bin/env node
/**
 * A keyboard walk through one page: it presses Tab repeatedly and records
 * which element takes focus each time, and whether it shows a focus ring.
 *
 *   node keys.cjs --url http://localhost:4331/some-page/ [--steps 40]
 *
 * Prints one line per Tab press: the element's tag and first class, its
 * label (its `aria-label`, or else its text), and `ring=false` where no
 * outline or box shadow shows it is focused. Read the list for stops that are
 * missing, out of order, hidden or without a ring.
 */

const { chromium } = require('playwright')

/** How many times to press Tab when `--steps` is not given. */
const DEFAULT_STEPS = 40

/** How many characters of each element's label to print. */
const LABEL_LENGTH = 50

/** The command-line options, as a map from name to value. */
function parseArguments(argv) {
  const options = {}
  for (let index = 0; index < argv.length; index += 2) {
    options[argv[index].replace(/^--/, '')] = argv[index + 1]
  }

  return options
}

;(async () => {
  const options = parseArguments(process.argv.slice(2))
  const steps = Number(options.steps ?? DEFAULT_STEPS)
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  await page.goto(options.url, { waitUntil: 'networkidle' })

  for (let step = 1; step <= steps; step++) {
    await page.keyboard.press('Tab')
    const description = await page.evaluate((labelLength) => {
      const element = document.activeElement
      const style = getComputedStyle(element)
      const hasRing =
        (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== 'none'
      const label = (element.getAttribute('aria-label') || element.textContent || '').trim().replace(/\s+/g, ' ')
      const firstClass = element.classList[0] ? `.${element.classList[0]}` : ''

      return `${element.tagName.toLowerCase()}${firstClass} "${label.slice(0, labelLength)}" ring=${hasRing}`
    }, LABEL_LENGTH)
    console.log(step, description)
  }

  await browser.close()
})()
