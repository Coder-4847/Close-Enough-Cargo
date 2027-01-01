#!/bin/sh
# Measures every contract in the real physics on four cores. Takes about two minutes.
set -e
cd "$(dirname "$0")/.."
dir=$(mktemp -d)
npx rolldown scripts/measure.ts --platform node --format esm -o "$dir/measure.mjs" > /dev/null
for i in 0 1 2 3; do node "$dir/measure.mjs" $i 4 "$dir/$i.json" & done
wait
node -e '
const fs = require("fs"); const all = Object.assign({}, ...[0, 1, 2, 3].map((i) => JSON.parse(fs.readFileSync(`${process.argv[1]}/${i}.json`))));
fs.writeFileSync("tests/measured.json", "{\n" + Object.keys(all).sort().map((k) => `${JSON.stringify(k)}: ${JSON.stringify(all[k])}`).join(",\n") + "\n}\n");
' "$dir"
