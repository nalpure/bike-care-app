---
name: brief
description: Write a task brief that the owner pastes into a fresh session, for another agent or to continue tomorrow. Use when the owner asks for a prompt, a hand-off or a brief for another session. Not for subagents you start yourself.
---

# Brief

The reader is an agent that knows nothing of this conversation, will read the root `CLAUDE.md` and its area's guide by itself, and is expected to think for itself: to question the ideas in the brief and propose better ones.

1. Say what has to be achieved, not how. Write it so the reader could find a better way than yours.
2. Leave out what the reader gets anyway: the repo's rules, how to branch, verify or hand in, the guides' contents, file-by-file steps, the story of how the conversation got here.
3. Keep only what this conversation knows and the repo does not: what the owner asked for and observed, what was tried and why it failed, which design boards apply, what is still open.
4. Your own ideas go under "Suggested approach", with the reason for each, as suggestions. Never present them, or anything else, as settled by the owner.
5. Check every fact you state (a PR merged, a branch, a file, a board name) against the repo or the canvas before you write it.
6. Give the brief in the chat as one code block the owner can copy. Short: what fits on a phone screen or two.

```
Task: <one line: what is true when it is done>

Goal: <why it matters; what the user or the owner will see>
Done when: <what the owner can check, on the phone or in the PR>

Known so far:
- <state: merged PRs, open branches, what was tried and why it failed>
- <design: canvas link and board names, if any>
- <what the owner said that bears on this, in their words where it helps>

Suggested approach (from an earlier session, not checked; question it):
- <idea, and why>

Open questions: <what is not settled yet; ask them with your first questions>
Areas: <content / core / player / stage / tools>

If you see a flaw in this brief or a better way, say so with your first questions, before you start.
```
