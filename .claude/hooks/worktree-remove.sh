#!/usr/bin/env bash
# WorktreeRemove hook: removes a worktree that worktree-create.sh made. Claude Code calls it
# on ExitWorktree and session clean-up, but not when an isolated subagent finishes: those
# worktrees stay until removed by hand (git worktree remove <path>).
# A worktree with uncommitted changes is kept: `git worktree remove` refuses and this hook
# fails, so nothing is lost. The branch goes only if it is merged (git branch -d).
set -uo pipefail
input=$(cat)
path=$(printf '%s' "$input" | tr '\n' ' ' | sed -nE 's/.*"worktree_path"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/p' | sed 's#\\\\#/#g')
[ -n "$path" ] || { echo "WorktreeRemove: no worktree_path in the hook input" >&2; exit 1; }
[ -d "$path" ] || exit 0

branch=$(git -C "$path" branch --show-current 2>/dev/null || true)
common=$(git -C "$path" rev-parse --path-format=absolute --git-common-dir)
root=$(dirname "$common")

git -C "$root" worktree remove "$path" >&2 || exit 1
# git leaves the node_modules link (worktree-create.sh) and its folder; rm on a link never touches the target.
[ -L "$path/node_modules" ] && rm -f "$path/node_modules"
rmdir "$path" 2>/dev/null
[ -n "$branch" ] && git -C "$root" branch -d "$branch" >&2 2>/dev/null || true
exit 0
