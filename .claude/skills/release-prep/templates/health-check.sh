#!/usr/bin/env bash
# The daily health check of the live site (.github/workflows/health-check.yml),
# which can also be run by hand: `bash scripts/health-check.sh`.
#
# It checks that the production site's pages load, that its sitemap lists as
# many pages as the real site has, that its other addresses redirect to it,
# that HTTPS is enforced, and that the certificate is not about to expire.
# With GH_TOKEN and GITHUB_REPOSITORY set, it also checks that Cloudflare's
# latest build of the default branch succeeded.
#
# Each failure prints one line saying what is wrong. The script exits with an
# error if there was any, so the workflow run fails and GitHub emails about
# it. It prints only addresses and status codes, never page content.

set -uo pipefail

# ---- Settings for this project ----

# The production site, without a trailing slash.
SITE='https://example.com'

# Pages that must answer 200: the home page, one ordinary page, and anything
# else whose loss would matter, such as an embedded app.
PAGES=(/ /about/ /sitemap.xml)

# Addresses that must redirect to the site's home page.
REDIRECTS=('https://www.example.com/' 'http://example.com/')

# The fewest pages the sitemap may list. Set it a little below the real count,
# so that a build that lost its content (and shows a placeholder) fails.
MIN_SITEMAP_PAGES=10

# The default branch, whose latest Cloudflare build is checked.
DEFAULT_BRANCH='main'

# ---- Settings that rarely change ----

# Warn this many days before the certificate expires. Cloudflare renews it on
# its own well before then, so getting this close means renewal is stuck.
MIN_CERTIFICATE_DAYS=14

# The GitHub App that reports Cloudflare's builds as checks.
CLOUDFLARE_APP='cloudflare-workers-and-pages'

failures=0

fail() {
  echo "FAIL: $1"
  failures=$((failures + 1))
}

pass() {
  echo "ok: $1"
}

# The status code of an address, without following redirects.
status_of() {
  curl -s -o /dev/null -w '%{http_code}' --max-time 20 "$1"
}

for path in "${PAGES[@]}"; do
  code="$(status_of "$SITE$path")"
  if [ "$code" = 200 ]; then
    pass "$path answers 200"
  else
    fail "$path answers $code, not 200"
  fi
done

pages="$(curl -s --max-time 20 "$SITE/sitemap.xml" | grep -o '<loc>' | wc -l)"
if [ "$pages" -ge "$MIN_SITEMAP_PAGES" ]; then
  pass "the sitemap lists $pages pages"
else
  fail "the sitemap lists $pages pages, fewer than $MIN_SITEMAP_PAGES: did the build lose its content?"
fi

for from in "${REDIRECTS[@]}"; do
  location="$(curl -s -o /dev/null -w '%{redirect_url}' --max-time 20 "$from")"
  if [ "$location" = "$SITE/" ]; then
    pass "$from redirects to $SITE/"
  else
    fail "$from redirects to '${location}', not $SITE/"
  fi
done

if curl -sI --max-time 20 "$SITE/" | grep -qi '^strict-transport-security:'; then
  pass 'HSTS header is sent'
else
  fail 'no Strict-Transport-Security header: check SSL/TLS → Edge Certificates in Cloudflare'
fi

host="${SITE#https://}"
expiry="$(echo | openssl s_client -servername "$host" -connect "$host:443" 2>/dev/null |
  openssl x509 -noout -enddate 2>/dev/null | sed 's/^notAfter=//')"
if [ -z "$expiry" ]; then
  fail 'could not read the certificate'
else
  days_left=$((($(date -d "$expiry" +%s) - $(date +%s)) / 86400))
  if [ "$days_left" -ge "$MIN_CERTIFICATE_DAYS" ]; then
    pass "the certificate has $days_left days left"
  else
    fail "the certificate expires in $days_left days"
  fi
fi

# Cloudflare's latest build of the default branch, from GitHub's checks API
# (https://docs.github.com/en/rest/checks/runs#list-check-runs-for-a-git-reference).
if [ -n "${GH_TOKEN:-}" ] && [ -n "${GITHUB_REPOSITORY:-}" ]; then
  conclusion="$(gh api "repos/$GITHUB_REPOSITORY/commits/$DEFAULT_BRANCH/check-runs" \
    --jq "[.check_runs[] | select(.app.slug == \"$CLOUDFLARE_APP\")][0].conclusion // \"none\"")"
  case "$conclusion" in
    success) pass "Cloudflare's latest build of $DEFAULT_BRANCH succeeded" ;;
    null | none) pass "Cloudflare's latest build of $DEFAULT_BRANCH has not finished, or has no check" ;;
    *) fail "Cloudflare's latest build of $DEFAULT_BRANCH ended '$conclusion': open the check on its latest commit for the log" ;;
  esac
fi

if [ "$failures" -gt 0 ]; then
  echo "$failures check(s) failed."
  exit 1
fi

echo 'All checks passed.'
