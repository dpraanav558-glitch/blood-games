#!/bin/bash
# Checks, tests and builds games, and puts the finished files into built/.
#
#   tools/build.sh             all games
#   tools/build.sh source      only this one
#
# It needs Blood 0.0.24, clang and the other tools of LLVM 18, and wasm-opt (npm install -g binaryen). The files in
# built/ are for the tests and the server. At the end it makes the smaller ones in built/small/ for the visitors.

set -u
cd "$(dirname "$0")/.."
# Without this the compiler uses instructions for many numbers at once, and version 0.0.24 gets shifts of small numbers
# wrong with them: https://github.com/anomalyco/blood/issues/4424
export BLOOD_CPU=generic

[ $# -gt 0 ] || set -- $(cd games && ls -d */ | tr -d /)
mkdir -p built
failed=0

blood check 2>&1 | grep -v '^ok' | head -60
[ "${PIPESTATUS[0]}" = 0 ] || exit 1
blood lint 2>&1 | grep -v -E '^(ok|no findings)' | head -40
if find kit games -name "*_tests.blood" | grep -q .; then
    # First every test once, and then the ones with a seed with 20 of them.
    for how in "" "--seeds 0:20"; do
        if said=$(blood test $how 2>&1); then
            echo "$said" | tail -1
        else
            echo "$said" | grep -v -E "^skipped|^ *pass" | tail -40
            failed=1
        fi
    done
fi
export BLOOD_WASM_LD="$PWD/tools/keep-parts.sh"
for name in "$@"; do
    KEEP="$PWD/out/parts/$name" blood build "$name" --target wasm32-unknown-unknown --emit cdylib --release --opt 2 \
        --lto full -o "built/$name.wasm" 2>&1 | grep -v '^ok' | head -40
    [ "${PIPESTATUS[0]}" = 0 ] || failed=1
    if command -v wasm-opt > /dev/null && [ -f "built/$name.wasm" ]; then
        wasm-opt -O3 --converge --enable-bulk-memory --enable-bulk-memory-opt --enable-mutable-globals \
            --enable-sign-ext --enable-nontrapping-float-to-int "built/$name.wasm" -o "built/$name.wasm" || failed=1
    fi
    [ -f "built/$name.wasm" ] && echo "$name: $(stat -c %s "built/$name.wasm") bytes"
done
# The smaller files are made from the parts of all games together. After one game on a fresh clone most are not there.
has_parts='const { existsSync, readFileSync } = require("fs");
process.exit(JSON.parse(readFileSync("built/games.json")).games.every((game) => existsSync("out/parts/" + game.name)) ? 0 : 1);'
if [ $failed = 0 ]; then
    if node -e "$has_parts"; then
        node tools/small.mjs || failed=1
    else
        echo "built/small was not remade: it needs the parts of all games. Run tools/build.sh without a name for that."
    fi
fi
exit $failed
