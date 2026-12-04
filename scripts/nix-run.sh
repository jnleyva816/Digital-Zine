#!/usr/bin/env bash
# Runs one command inside the repo's shell.nix on NixOS, and as is elsewhere:
#   scripts/nix-run.sh npx tsc --noEmit
# The words are quoted for bash, so arguments with spaces or quotes pass through unchanged.
# This is the Makefile's NODE; by hand, `nix-shell --run '<command>'` does the same (AGENTS.md).
set -euo pipefail
if [ -e /etc/NIXOS ] && command -v nix-shell >/dev/null; then
  root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
  exec nix-shell "$root/shell.nix" --run "$(printf '%q ' "$@")"
fi
exec "$@"
