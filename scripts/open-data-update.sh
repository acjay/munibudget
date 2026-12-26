#!/usr/bin/env bash
# Opens a pull request for new data, or updates the one that is open. Run by
# .github/workflows/update-data.yml, on a clean checkout of main.
#
# The pull request changes only data.lock.json, and comes from $BRANCH, which holds main and one commit.
# Each update replaces that commit, so do not push other commits there. Nothing is pushed when the branch
# is already up to date, because every push starts a preview build.
#
# Closing the pull request declines that data: it is not proposed again until the data changes again, or
# someone runs the workflow by hand ($AUTOMATIC is not "true").
#
# Needs BRANCH, PREVIEW_URL, AUTOMATIC, GH_TOKEN, and the variables that GitHub Actions sets.
set -euo pipefail

summary() { echo "$1" | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"; }

open_pull_request() { gh pr list --head "$BRANCH" --state open --json number --jq '.[0].number // empty'; }

work="$(mktemp -d)"
changes="$work/changes.md"
node scripts/propose-data-update.ts "$changes"
number="$(open_pull_request)"

if [ ! -f "$changes" ]; then
  summary 'No changes: the site already shows the latest data.'

  # The new data was merged another way, or was taken back, so the open pull request has nothing to offer.
  if [ -n "$number" ]; then
    gh pr close "$number" --comment 'The site already shows everything it uses from the latest data, so this is no longer needed.'
  fi
  exit 0
fi

base="$(git rev-parse HEAD)"
if git fetch --quiet origin "$BRANCH" 2>/dev/null; then
  proposed="$(git show FETCH_HEAD:data.lock.json 2>/dev/null || true)"
  if [ "$proposed" = "$(cat data.lock.json)" ]; then
    if [ -z "$number" ] && [ "$AUTOMATIC" = true ]; then
      summary 'This data was already proposed, and its pull request was closed. Run the workflow by hand to propose it again.'
      exit 0
    fi

    if [ -n "$number" ] && [ "$(git rev-parse FETCH_HEAD^)" = "$base" ]; then
      summary "Pull request #$number already has the latest data."
      exit 0
    fi
  fi
fi

now="$(TZ=America/New_York date '+%Y-%m-%d %H:%M %Z')"
title="Update data ($now)"

git switch --quiet -C "$BRANCH"
git add data.lock.json
git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit --quiet -m 'Update the data to the latest commit of munibudget-data'
git push --quiet --force origin "$BRANCH"

body="$work/body.md"
{
  echo "**Preview:** $PREVIEW_URL"
  echo
  echo 'The data repository has data that the site does not show yet. Merging this publishes it, and reverting the merge takes it back.'
  echo
  cat "$changes"
  echo
  echo "Opened by the [Update data]($GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/workflows/update-data.yml) workflow, which updates this pull request when the data changes again. Close it to decline this data."
} > "$body"

if [ -n "$number" ]; then
  gh pr edit "$number" --title "$title" --body-file "$body"
  summary "Updated pull request #$number."
else
  gh pr create --base main --head "$BRANCH" --title "$title" --body-file "$body"
  summary 'Opened a pull request for the new data.'
fi
