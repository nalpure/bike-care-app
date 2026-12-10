---
name: pull-request
description: Hand in a task. Rebase its branch on main, run the full verification, push, and open the pull request whose description is the report for the owner. Use at the end of every task that changed the repo, and again to update the description after more commits on the branch.
---

# Pull request

1. `git fetch origin`, then `git rebase origin/main`.
2. Verify as much as the change needs. Docs, skills or comments only: nothing to run. A small change in one area: the `verify` skill's quick level. Anything bigger (several areas, screens, the 3D view, the build tool's rules, the schema): its full level. Under Checks, say which and why.
3. `git push --force-with-lease origin HEAD`.
4. Write the report below to `scratch/pr.md`, then `gh pr create --base main --title "<what is true now, one line>" --body-file scratch/pr.md`; if the branch already has an open pull request, `gh pr edit --body-file scratch/pr.md`.
5. Never merge; the owner merges with "Rebase and merge". In the chat: the link and one line on what the owner must do.
6. Unless you are a subagent, your last action is a PushNotification (root `CLAUDE.md`): one line under 200 characters that leads with what the owner must do ("Review PR #<n>: ...").

An owner answer in a comment that changes what is built goes where root `CLAUDE.md` says ("An owner answer"), as a new commit on the branch; then run this skill again.

## The report

Written for someone who knows the repository a little but has not followed this task. The bigger picture: no file lists, no code details.

```
## Goal
What the work set out to do and why it mattered.

## Result
Whether it worked: what is true now, what is still missing or turned out
differently than planned. The next part, if there is one.

## What's different for you
What the owner sees or does differently: the app, the content, how agents work.

## Try it yourself
Only when there is something to see or run. Exact steps from a fresh
terminal: `gh pr checkout <n>`, then the command, which test bike, which
screens or a link that opens them, and what the owner should see there.

## Decisions I made
One line each: what you chose over what, why, how to undo it. Start from the
`Decision:` lines in `git log origin/main..HEAD`.

## Questions for you
Numbered, one per point you could not settle or want the owner to confirm,
including the `Question:` lines in the log. Each answerable without opening
the code: what it affects, the options, your recommendation.

## Further notes
Optional; leave it out when there is nothing.

## Checks
Which verify level and why, then one line per step: passed, or failed with
the first error line.
```
