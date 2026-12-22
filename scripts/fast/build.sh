#!/bin/sh
# Builds the fast engine: scripts/fast/castles (not kept in git).
cd "$(dirname "$0")" && clang -O3 -march=native -Wall -Wextra -o castles castles.c -lm
