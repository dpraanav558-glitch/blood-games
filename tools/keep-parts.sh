#!/bin/bash
# Stands in for the linker while tools/build.sh runs, and keeps a copy of every part of the game for tools/small.mjs.
for one in "$@"; do
    case "$one" in @*)
        rm -rf "$KEEP" && mkdir -p "$KEEP"
        number=0
        for part in $(tr -d "'\"" < "${one#@}"); do
            [ -f "$part" ] && cp "$part" "$KEEP/$((number++)).o"
        done ;;
    esac
done
exec "$(command -v wasm-ld-18 || command -v wasm-ld)" "$@"
