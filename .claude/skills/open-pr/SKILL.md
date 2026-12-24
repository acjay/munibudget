---
name: open-pr
description: Open a pull request the shared way - from a fresh branch, its description starting with the preview build's URL, a Verification section, and screenshots stored in the sibling screenshots repository and linked by raw URL. Also covers stacked pull requests and follow-ups after a merge. Use whenever you open or update a pull request.
---

# Open a pull request

The project's `CLAUDE.md` gives, under **Project settings**:

- the preview URL pattern;
- the screenshots repository;
- the default branch, if it isn't `main`.

## 1. Branch

- **New work:** `git fetch origin` first, then `git checkout -b <topic> origin/<default>`. Use a short topic name: it becomes part of the preview URL.
- **Work that builds on an unmerged pull request:** branch from that pull request's branch instead, and target it in step 4 (a stacked pull request).
  - Keep it up to date by merging the base branch into it, never by rebasing or force-pushing.
  - Once the base merges, retarget the stacked pull request to the default branch:
    ```bash
    gh api -X PATCH repos/<owner>/<repo>/pulls/<n> -f base=<default>
    ```
- **A follow-up to a pull request that has merged:** first check whether all its commits made it in:
  ```bash
  git fetch origin && git log --oneline origin/<default>..origin/<old-branch>
  ```
  If any are listed, they never merged. Cherry-pick them onto a new branch from the default branch, and say so in the new pull request.

## 2. Commit and push

- Format, type-check and test first (the project's commands).
- Write commit messages that say what changed and why.
- Push with `git push -u origin <branch>`.

## 3. Write the description

Write it to a file in the scratchpad, in this order:

```markdown
**Preview:** <preview URL for this branch>

<What changed and why, briefly: a short paragraph, then bullets for the parts.>

## Verification

- <Each check: what was run or compared, and what it found.>
- <What couldn't be verified here, and what would show it works.>

## Screenshots

<Added in step 5, if any.>
```

- **Preview URL:** fill the branch into the project's pattern, lowercased, with characters other than letters and digits turned into `-`:
  ```bash
  echo "<branch>" | tr 'A-Z' 'a-z' | sed 's/[^a-z0-9]/-/g'
  ```
- End with the attribution lines the session's instructions give, if any.

## 4. Open it

```bash
gh api repos/<owner>/<repo>/pulls -f title="<title>" -f head=<branch> -f base=<base> -F body=@<scratchpad>/pr.md --jq '.number, .html_url'
```

Give the user a link to it, as `[<owner>/<repo>#<n>](<url>)`.

## 5. Screenshots, once you have the number

1. Compose them into a few sheets with `screenshot-sheet`, rather than many separate images.
2. Clone the screenshots repository, if it isn't here already. In a cloud session, attach it to the session first.
3. Copy the sheets into `pr-<n>/` there, and commit with a message that doesn't mention the pull request's number, e.g. "Site background screenshots". Push:
   ```bash
   git -c push.negotiate=true push
   ```
4. Link each one in the description by raw URL, then update the description:
   ```bash
   gh api -X PATCH repos/<owner>/<repo>/pulls/<n> -F body=@<scratchpad>/pr.md
   ```
   Raw URLs have this form: `https://raw.githubusercontent.com/<owner>/<screenshots-repo>/main/pr-<n>/<name>.png`.

## 6. Keep it current

When later commits change what the pull request does, update its description: the summary, the Verification section, and the screenshots. Don't overwrite images that are already linked, as people may have seen them. Add new files (e.g. `phone-2.png`), and label which shots show an earlier state.
