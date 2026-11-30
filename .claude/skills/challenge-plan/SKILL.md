---
name: challenge-plan
description: Before a bigger task, have the plan-challenger agent (Opus) challenge your plan, weigh its review, then show the owner the plan and the questions and wait for the okay. Use when the owner asks for it.
---

# Challenge the plan

If the task is unclear, you may ask the owner first. Otherwise run this before asking anything.

1. Read what the task touches, then write the plan to `scratch/plan-<task>.md`. Lay it out without arguing for it:
   - the owner's request, word for word
   - the goal, and how you will know it is met
   - what is out of scope
   - the steps in order, with the area and files of each
   - subagents, if any: type, model, and the path to each one's prompt file (also in `scratch/`)
   - verification: which tests come first, which `verify` level, how each goal is shown to be met
   - assumptions and risks
   - questions for the owner: the full question, the options, your recommendation and why
2. Spawn the `plan-challenger` agent with only the path to the plan, and wait for its review.
3. Weigh every point: accept, adapt or reject, with one line of reason each. Rejecting is fine; not all of it will fit. Update the plan and the questions.
4. Show the owner the plan in the chat, written for someone who doesn't know the project well. Its first sections are those of the pull request report (`pull-request` skill): Goal, and What will change for you. Then what will be done and how, as a readable overview with a small diagram where it helps. Go into more depth where you have questions, and skip the obvious. End with **From the review**: what the plan took from it, what you rejected and why (one line each), and the radical alternatives in a line or two each.
5. Send the PushNotification (root `CLAUDE.md`), then ask the questions with AskUserQuestion, recommendation first; each question must make sense without the chat above it. Wait for the owner's okay even when there are no questions.
