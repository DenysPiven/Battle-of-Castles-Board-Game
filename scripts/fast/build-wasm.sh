#!/bin/sh
# Builds the C engine for the site: src/castles-wasm.js, one file with the WebAssembly inside. Needs Emscripten (emcc).
cd "$(dirname "$0")" && emcc -O3 castles.c -o ../../src/castles-wasm.js \
  -sMODULARIZE -sEXPORT_ES6 -sSINGLE_FILE -sENVIRONMENT=web,worker,node \
  -sEXPORTED_FUNCTIONS=_fast_setup,_fast_wire,_fast_move -sEXPORTED_RUNTIME_METHODS=ccall,HEAP32 \
  -sINITIAL_MEMORY=67108864 -sALLOW_MEMORY_GROWTH -sSUPPORT_LONGJMP=emscripten
