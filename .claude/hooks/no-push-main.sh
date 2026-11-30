#!/usr/bin/env bash
# PreToolUse hook (Bash and PowerShell tools): refuses an agent's push to main and
# `gh pr merge`; the owner merges pull requests. Exit 2 blocks the call and shows the
# message to the agent. Registered in .claude/settings.json; the owner's own terminal
# is not affected.
input=$(cat)
cmd=$(printf '%s' "$input" | tr '\n' ' ')
end='([[:space:]"'"'"';&|)]|\\n|$)'
# A command starts the tool input or follows ; & | ( or a newline, so text inside a
# commit message or a PR body does not count.
start='("command"[[:space:]]*:[[:space:]]*"|[;&|(][[:space:]]*|\\n[[:space:]]*)'

refuse() {
  echo "Refused: $1 Agents never push to main and never merge. Push your branch (git push origin HEAD) and open a pull request with the pull-request skill." >&2
  exit 2
}

if printf '%s' "$cmd" | grep -qE "${start}gh[[:space:]]+pr[[:space:]]+merge$end"; then
  refuse "gh pr merge."
fi

push="${start}git([[:space:]]+-C[[:space:]]+[^[:space:]]+)?[[:space:]]+push"
if printf '%s' "$cmd" | grep -qE "$push$end"; then
  # An explicit main as the target: `origin main`, `HEAD:main`, `refs/heads/main`.
  if printf '%s' "$cmd" | grep -qE "$push[^;&|]*([[:space:]]|:)(refs/heads/)?main$end"; then
    refuse "a push to main."
  fi
  # No explicit target, but the current branch is main.
  dir=$(printf '%s' "$input" | sed -n 's/.*"cwd"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | sed 's/\\\\/\//g')
  branch=$(git -C "${dir:-.}" branch --show-current 2>/dev/null)
  if [ "$branch" = "main" ]; then
    refuse "a push while on main."
  fi
fi
exit 0
