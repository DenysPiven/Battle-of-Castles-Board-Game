#!/bin/sh
# Builds the game's bot for the site: src/lamp-wasm.js, one file with the WebAssembly inside. Needs Emscripten (em++).
cd "$(dirname "$0")" && em++ -std=c++20 -O3 -msimd128 -fno-exceptions lamp.cpp -o ../../src/lamp-wasm.js \
  -sMODULARIZE -sEXPORT_ES6 -sSINGLE_FILE -sENVIRONMENT=web,worker,node \
  -sEXPORTED_FUNCTIONS=_fast_setup,_fast_wire,_fast_move,_fast_spins,_fast_winner -sEXPORTED_RUNTIME_METHODS=ccall,HEAP32 \
  -sINITIAL_MEMORY=134217728 -sALLOW_MEMORY_GROWTH -sSTACK_SIZE=2MB
