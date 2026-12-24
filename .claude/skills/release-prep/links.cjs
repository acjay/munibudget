#!/usr/bin/env node
/**
 * A link checker for a built static site: it reads every HTML file in the
 * build folder and checks each `href` and `src`.
 *
 *   node links.cjs --dist dist [--host example.com,www.example.com] [--external-out external.txt]
 *
 * An internal link must lead to a file in the build, and a link with a
 * `#fragment` to an element with that `id` on the page it leads to. Absolute
 * links to one of the `--host` names count as internal. Every other absolute
 * link is external: it is not fetched, only listed in `--external-out`, so
 * that a person can check them by hand.
 *
 * Prints the number of pages, broken links and external links, then each
 * broken link with the page it is on. Exits with an error if any link is
 * broken.
 */

const fs = require('fs')
const path = require('path')

/** The command-line options, as a map from name to value. */
function parseArguments(argv) {
  const options = {}
  for (let index = 0; index < argv.length; index += 2) {
    options[argv[index].replace(/^--/, '')] = argv[index + 1]
  }

  return options
}

/** Every HTML file under a folder, as absolute paths. */
function htmlFiles(folder) {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name)
    if (entry.isDirectory()) {
      return htmlFiles(full)
    }

    return entry.name.endsWith('.html') ? [full] : []
  })
}

/** The file an internal link's path leads to, or null if there is none. */
function resolveTarget(root, page, linkPath) {
  if (!linkPath) {
    return page
  }

  const base = linkPath.startsWith('/') ? root : path.dirname(page)
  const full = path.normalize(path.join(base, decodeURIComponent(linkPath).replace(/^\/+/, '')))
  const candidates = [full, path.join(full, 'index.html'), `${full}.html`]

  return candidates.find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile()) ?? null
}

/** Decode the few HTML entities that appear in attribute values. */
function unescapeAttribute(value) {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
}

const LINK_ATTRIBUTE = /\s(?:href|src)="(?<url>[^"]*)"/g
const ID_ATTRIBUTE = /\sid="(?<id>[^"]+)"/g
const SKIPPED_SCHEMES = /^(?:mailto|tel|data|javascript):/

const options = parseArguments(process.argv.slice(2))
const root = path.resolve(options.dist ?? 'dist')
const internalHosts = new Set((options.host ?? '').split(',').filter(Boolean))
const pages = new Map(htmlFiles(root).map((file) => [file, fs.readFileSync(file, 'utf8')]))
const idsByPage = new Map()
const broken = new Set()
const external = new Set()

for (const [page, text] of pages) {
  for (const match of text.matchAll(LINK_ATTRIBUTE)) {
    const url = unescapeAttribute(match.groups.url)
    if (SKIPPED_SCHEMES.test(url)) {
      continue
    }

    const parsed = new URL(url, 'http://internal.invalid/')
    const isAbsolute = /^https?:\/\//.test(url)
    if (isAbsolute && !internalHosts.has(parsed.hostname)) {
      external.add(url)
      continue
    }

    const linkPath = isAbsolute ? parsed.pathname : url.split('#')[0].split('?')[0]
    const target = resolveTarget(root, page, linkPath)
    const pageName = path.relative(root, page)
    if (target === null) {
      broken.add(`${pageName}  ${url}`)
      continue
    }

    const fragment = decodeURIComponent(parsed.hash.slice(1))
    if (fragment && target.endsWith('.html')) {
      if (!idsByPage.has(target)) {
        idsByPage.set(
          target,
          new Set([...(pages.get(target) ?? '').matchAll(ID_ATTRIBUTE)].map((idMatch) => idMatch.groups.id)),
        )
      }

      if (!idsByPage.get(target).has(fragment)) {
        broken.add(`${pageName}  ${url}  (no element with that id)`)
      }
    }
  }
}

console.log(`${pages.size} pages; ${broken.size} broken links; ${external.size} external links`)
for (const line of [...broken].sort()) {
  console.log(`BROKEN  ${line}`)
}

if (options['external-out']) {
  fs.writeFileSync(options['external-out'], [...external].sort().join('\n') + '\n')
}

process.exitCode = broken.size > 0 ? 1 : 0
