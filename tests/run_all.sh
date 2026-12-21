#!/usr/bin/env bash
# Prove automatiche di Fiber Tools: server (simulato in Node) e app (Chrome con Playwright).
# Uso: bash tests/run_all.sh   — esce con errore se una prova fallisce.
cd "$(dirname "$0")/.." || exit 1
fail=0; failed=()
echo "== Prove del server =="
for t in tests/*_test.js; do
  out=$(node "$t" 2>&1); last=$(echo "$out" | grep -E "^FALLITI" | tail -1)
  if ! echo "$last" | grep -qE "^FALLITI.*nessuno$" || echo "$out" | grep -q "^FAIL"; then echo "✗ $t"; echo "$out" | grep -E "FAIL|Error" | head -5; fail=1; failed+=("$t"); else echo "✓ $t"; fi
done
echo "== Prove dell'app =="
python3 -m http.server 8765 >/dev/null 2>&1 & srv=$!
sleep 1
export PYTHONPATH="$PWD/tests/_patch${PYTHONPATH:+:$PYTHONPATH}"
for t in tests/*_ui.py tests/*_test.py tests/ux3_share.py; do
  [ -f "$t" ] || continue
  out=$(timeout 400 python3 -u "$t" 2>&1); last=$(echo "$out" | grep -E "^FALLITI" | tail -1)
  if ! echo "$last" | grep -qE "^FALLITI.*nessuno$" || echo "$out" | grep -q "^FAIL"; then echo "✗ $t"; echo "$out" | grep -E "FAIL|Error" | head -5; fail=1; failed+=("$t"); else echo "✓ $t"; fi
done
kill $srv 2>/dev/null
if [ $fail = 1 ]; then echo; echo "PROVE FALLITE: ${failed[*]}"; exit 1; fi
echo; echo "Tutte le prove sono passate."
