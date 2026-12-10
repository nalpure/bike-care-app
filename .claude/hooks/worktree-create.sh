#!/usr/bin/env bash
# WorktreeCreate hook: makes the git worktree for isolated subagents, EnterWorktree and
# `claude --worktree`, in place of Claude Code's own logic. Why: VS Code hands Claude Code
# the project path with a lower-case drive letter (c:\...), git reports C:/..., and Claude
# Code's own check then refuses every worktree it made. This hook prints git's spelling.
# Contract: the worktree path is the last line on stdout; everything else goes to stderr.
# Registered in .claude/settings.json, next to worktree-remove.sh.
set -euo pipefail
input=$(cat)
name=$(printf '%s' "$input" | tr '\n' ' ' | sed -nE 's/.*"name"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/p')
if ! printf '%s' "$name" | grep -qE '^[A-Za-z0-9][A-Za-z0-9._-]*$' || [[ $name == *..* ]]; then
  echo "WorktreeCreate: unusable worktree name '$name'" >&2
  exit 1
fi

# The main checkout, also when this session itself runs inside a worktree.
common=$(git -C "${CLAUDE_PROJECT_DIR:-.}" rev-parse --path-format=absolute --git-common-dir)
root=$(dirname "$common")
dir="$root/.claude/worktrees/$name"

# Start from the newest main, like Claude Code's default; fall back to the local main offline.
git -C "$root" fetch -q origin main >&2 || echo "WorktreeCreate: fetch failed, starting from the local main" >&2
base=origin/main
git -C "$root" rev-parse -q --verify "$base" >/dev/null || base=main

git -C "$root" worktree add --no-track -b "worktree-$name" "$dir" "$base" >&2

# The main checkout's packages, linked (a Windows junction), so npm test and the e2e run work at once.
# A task that changes package.json removes the link first (rm node_modules) and runs npm ci, or it installs into the main checkout.
if [ -d "$root/node_modules" ]; then
  MSYS2_ARG_CONV_EXCL='*' cmd /c mklink /J "$(cygpath -w "$dir/node_modules")" "$(cygpath -w "$root/node_modules")" >&2 ||
    echo "WorktreeCreate: could not link node_modules; run npm ci in the worktree" >&2
fi
echo "$dir"
