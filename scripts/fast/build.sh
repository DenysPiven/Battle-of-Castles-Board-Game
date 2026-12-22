#!/bin/sh
# Builds the fast engine: scripts/fast/castles (not kept in git). The new file replaces the old one in one step,
# so a search that is running keeps working.
cd "$(dirname "$0")" && clang -O3 -march=native -Wall -Wextra -o castles.new castles.c -lm && mv castles.new castles
