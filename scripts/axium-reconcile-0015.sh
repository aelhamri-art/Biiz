#!/usr/bin/env bash
# AXIUM-000: reconcile ONLY migration 0015 after proving its exact effects.
# Default is check/rollback. Use approved PostgreSQL connection environment (PGSERVICE/PG*).
set -euo pipefail
cd "$(dirname "$0")/.."
mode="${1:---check}"
case "$mode" in
  --check) apply=false ;;
  --apply)
    [[ "${AXIUM_RECONCILE_ACK:-}" == "0015" && -n "${AXIUM_BACKUP_REF:-}" ]] || { echo "Refused: verified backup reference and explicit AXIUM_RECONCILE_ACK=0015 required." >&2; exit 2; }
    apply=true ;;
  *) echo "Usage: bash scripts/axium-reconcile-0015.sh [--check|--apply]" >&2; exit 2 ;;
esac
ledger=$(python3 - <<'PY'
import hashlib,json,pathlib
root=pathlib.Path("drizzle/migrations")
entries=json.loads((root/"meta/_journal.json").read_text())["entries"]
rows=[]
for e in entries:
    if e["idx"]<=15:
        rows.append({"idx":e["idx"],"created_at":e["when"],"hash":hashlib.sha256((root/(e["tag"]+".sql")).read_bytes()).hexdigest()})
assert [x["idx"] for x in rows]==list(range(16))
print(json.dumps(rows,separators=(",",":")))
PY
)
psql -X -v ON_ERROR_STOP=1 -v expected_ledger="$ledger" -v apply="$apply" -f scripts/axium-reconcile-0015.sql
