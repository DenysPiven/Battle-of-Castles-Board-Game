#!/bin/sh
# Builds the game's bot for the site, each one file with the WebAssembly inside: src/lamp-wasm.js for the plain rules and
# src/attack-wasm.js for the chain reaction and the relay. Needs Emscripten (em++).
cd "$(dirname "$0")" || exit 1
for name in ${1:-lamp attack}; do
  em++ -std=c++20 -O3 -msimd128 -fno-exceptions $name.cpp -o ../../src/$name-wasm.js \
    -sMODULARIZE -sEXPORT_ES6 -sSINGLE_FILE -sENVIRONMENT=web,worker,node \
    -sEXPORTED_FUNCTIONS=_fast_setup,_fast_wire,_fast_move,_fast_spins,_fast_winner -sEXPORTED_RUNTIME_METHODS=ccall,HEAP32 \
    -sINITIAL_MEMORY=$([ $name = lamp ] && echo 134217728 || echo 33554432) -sALLOW_MEMORY_GROWTH -sSTACK_SIZE=2MB || exit 1
done
