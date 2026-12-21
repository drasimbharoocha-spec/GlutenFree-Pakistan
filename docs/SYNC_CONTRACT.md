# Offline sync contract (client ⇄ server)

> **v1 (static launch) does not need this feed.** Releases ship as a full snapshot; `mergeSnapshot()` adopts a newer `version` and keeps anything removed as *withdrawn*. This incremental-feed contract is for a future server (v2).

The client (`client/core.js: applyChanges`) is implemented and tested against this contract. The server side of items 1–3 is **not yet implemented**; it must be built and tested against a real Postgres.

## What the client does
1. First run: load a **snapshot** (`bundle.json`) containing the whole published catalogue and a `cursor` (last `change_id` included).
2. Then repeatedly fetch changes with `change_id > cursor`, apply in order, store the new cursor.
3. Guarantees (each covered by `tests/core.test.mjs`): idempotent replay; strictly ordered; older `entity_version` never overwrites newer; withdrawals keep the record and mark it; a change that cannot be applied **halts the cursor** and sets `needs_resync` instead of skipping it.

## Feed record
`{change_id, entity_type, entity_id, operation, entity_version, published_at, payload}`

| entity_type | operation | payload |
|---|---|---|
| `catalog_item` | `upsert` | the full denormalised item: names (en/ur), aliases, category, brand, `cities`, `outlet`, `variants[]` each with `formulation` and current `assessment` |
| `product_assessment` / `menu_assessment` / `catalog_assessment` | `upsert` | `catalog_item_id`, `product_variant_id?`, `formulation_id`, `assessment{status, rationale(+_ur), conditions(+_ur), limitations(+_ur), reviewed_at, next_review_at, evidence[{type,title,url,date}]}` |
| `catalog_item` / `product_variant` / `safety_assessment` | `withdraw` | `reason`, `withdrawn_at` |
| `product_variant` | `deactivate` | — |

## Server work required
1. `get_catalogue_snapshot()` RPC returning the shape in `client/data/bundle.json` (published rows only).
2. Emit `catalog_item` upserts when a published item, variant or formulation changes.
3. Extend `publish_assessment` so the `database_changes.payload` carries the full assessment shown above (today it carries IDs/status only).
4. A server-side check that the snapshot never contains a non-`unverified` status without evidence (the client re-checks this defensively).
