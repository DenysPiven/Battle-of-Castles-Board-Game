#!/bin/sh
# Builds the fast engine: scripts/fast/castles (not kept in git): the rules and the old search from castles.c, the
# game's bot from lamp.hpp. The new file replaces the old one in one step, so a search that is running keeps working.
cd "$(dirname "$0")" && clang -O3 -march=native -Wall -Wextra -DLAMP -c -o castles.o castles.c \
  && clang++ -std=c++20 -O3 -march=native -c -o lamp.o lamp.cpp \
  && clang++ -o castles.new castles.o lamp.o -lm && mv castles.new castles; rm -f castles.o lamp.o
