# Run project commands through the repo's shell.nix instead (AGENTS.md, "Environment"):
#   nix-shell --run '<command>'          by hand
#   scripts/nix-run.sh <command>         from scripts and the Makefile
# shell.nix brings Node 22, OpenSSL, the Prisma engines, and Chromium, and sets the paths below.
# Sourcing this file only sets those Prisma and Playwright paths, for a shell that already has
# Node; it is kept for that case. Does nothing on other systems.
if [ -e /etc/NIXOS ] && command -v nix >/dev/null; then
  _e=$(nix build --no-link --print-out-paths nixpkgs#prisma-engines_6)
  export PRISMA_QUERY_ENGINE_LIBRARY="$_e/lib/libquery_engine.node"
  export PRISMA_SCHEMA_ENGINE_BINARY="$_e/bin/schema-engine"
  export PRISMA_ENGINES_CHECKSUM_IGNORE_MISSING=1
  export PLAYWRIGHT_CHROMIUM_EXECUTABLE="$(nix build --no-link --print-out-paths nixpkgs#chromium)/bin/chromium"
  unset _e
fi
