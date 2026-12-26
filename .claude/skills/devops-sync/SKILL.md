---
name: devops-sync
description: Update this project's copy of the shared workflow and skills from the acjay/devops repository, and open a pull request with the result. Use when asked to update or sync the shared workflow, or after a change to acjay/devops. To start a new project, follow the new-project playbook in acjay/devops instead.
---

# Sync the shared workflow

To set up a new project, follow the [`new-project` playbook](https://github.com/acjay/devops/blob/main/new-project/SKILL.md) in acjay/devops instead. It runs this sync as one of its steps.

This project's `.claude/devops/WORKFLOW.md`, and its shared skills, are copies from [acjay/devops](https://github.com/acjay/devops). The list of shared skills is in `.claude/devops/skills.txt`.

**Change them there, not here.** A change made here is overwritten by the next sync.

## The automatic sync

A project with `.github/workflows/sync-devops.yml` syncs itself: when the shared files change, devops starts that workflow, which opens or updates a pull request. To sync at another time, run it by hand instead of following the steps below: **Actions** → **Sync devops** → **Run workflow**. Its header comment explains how it works, and why it never runs code from devops.

- **Never merge its pull request, or switch it to `MODE: commit`, unless the user asks you to.** Their review is what keeps a change to devops from reaching the project unseen.
- **If a project doesn't have it,** offer to add it (step 4 of the `new-project` playbook).
- **The sync can't update the workflow file itself.** If it differs from the template in acjay/devops, [`new-project/templates/sync-devops.yml`](https://github.com/acjay/devops/blob/main/new-project/templates/sync-devops.yml), by more than its `MODE` and any steps marked as the project's own, offer to update it in a pull request of its own.

## Steps, by hand

1. **Get acjay/devops.**
   - In a cloud session, attach it to the session first (read access is enough).
   - Clone it shallowly to `/home/user/devops`, or update the clone you have.
2. **Branch in the project** from the latest default branch (see `open-pr`).
3. **Run the sync:**

   ```bash
   bash /home/user/devops/sync.sh <project-dir>
   ```

   - It replaces the copies, and removes skills that devops no longer has.
   - If `CLAUDE.md` didn't import the workflow yet, it adds the import. If there was no `CLAUDE.md`, it creates one with a **Project settings** section to fill in.

4. **Look at the diff.** If `CLAUDE.md` has rules that `WORKFLOW.md` now covers, remove them from `CLAUDE.md`, keeping only what's particular to this project.
5. **Commit and open a pull request** (see `open-pr`). Say which devops version it brings: it's in `.claude/devops/SOURCE`.

## Improving the shared workflow

When you learn something in a project that would help in every project (a check that caught a bug, a rule that saved a mistake), offer to add it to acjay/devops:

1. Branch there and edit `WORKFLOW.md` or a skill. Keep it generic: projects' particulars belong in their own `CLAUDE.md`.
2. Open a pull request there.
3. Once it merges, each project with the automatic sync gets a pull request within minutes. Sync the others by hand.
