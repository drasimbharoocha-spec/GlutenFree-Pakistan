// Release-criteria tests from the project plan ("What must be tested before launch?").
// Run: node --test tests/core.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { search, lookupBarcode, displayStatus, summarize, applyChanges, staleness, normalize } from '../client/core.js';

const load = f => JSON.parse(readFileSync(new URL(`../client/data/${f}`, import.meta.url), 'utf8'));
const base = () => load('bundle.json');
const feed = () => load('changes.json');
const NOW = new Date('2026-12-14T00:00:00Z');
const ids = r => r.items.map(x => x.item.id);

test('English, Urdu and Roman Urdu searches return the same underlying product', () => {
  const db = base();
  for (const q of ['rice crackers', 'رائس کریکرز', 'chawal ke crackers', 'Rice Crakers'])  // last one is a misspelling
    assert.ok(ids(search(db, q)).includes('i_rice_crackers'), `query "${q}" should find i_rice_crackers`);
});

test('Roman Urdu spelling variants of ingredients resolve to the same ingredient', () => {
  const db = base();
  for (const q of ['sooji', 'suji', 'سوجی', 'semolina'])
    assert.ok(search(db, q).ingredients.some(h => h.ingredient.id === 'semolina'), q);
  for (const q of ['daal', 'dal', 'دال']) assert.ok(search(db, q).ingredients.some(h => h.ingredient.id === 'lentil'), q);
});

test('rai means mustard seed, never rye (translation safety)', () => {
  const hits = search(base(), 'rai').ingredients.map(h => h.ingredient.id);
  assert.ok(hits.includes('mustard_seed'));
  assert.ok(!hits.includes('rye'));
});

test('searching "maida" returns the ingredient warning and products that list it', () => {
  const r = search(base(), 'maida');
  const hit = r.ingredients.find(h => h.ingredient.id === 'maida');
  assert.ok(hit, 'ingredient card present');
  assert.equal(hit.ingredient.gluten_relevance, 'contains_gluten');
  assert.ok(hit.usedIn.some(u => u.item.id === 'i_pakora_mix'));
});

test('product variants are not confused across manufacturing countries', () => {
  const db = base();
  const item = db.items.i_rice_crackers;
  const pk = displayStatus(item, item.variants.find(v => v.manufacturing_country === 'PK'), NOW);
  const my = displayStatus(item, item.variants.find(v => v.manufacturing_country === 'MY'), NOW);
  assert.equal(pk.status, 'verified_gf');
  assert.equal(my.status, 'contains_gluten');
  // A product with mixed variants must never summarise as one status.
  const s = summarize(item, NOW);
  assert.equal(s.kind, 'varies');
  assert.deepEqual([...s.statuses].sort(), ['contains_gluten', 'verified_gf']);
});

test('barcode lookup is exact: the right variant, or nothing', () => {
  const db = base();
  assert.equal(lookupBarcode(db, '9990000000011').variant.id, 'v_rc_pk');
  assert.equal(lookupBarcode(db, '9990000000028').variant.id, 'v_rc_my');
  assert.equal(lookupBarcode(db, '9990000000099'), null);       // unknown code: not found, never guessed
  const r = search(db, '9990000000099');
  assert.equal(r.empty, true);
  assert.equal(r.items.length, 0);
});

test('an unverified or unassessed product is never presented as verified', () => {
  const db = base();
  const un = db.items.i_unassessed;
  const d = displayStatus(un, un.variants[0], NOW);
  assert.equal(d.status, 'unverified');
  assert.equal(d.reason, 'no_assessment');
  assert.equal(displayStatus(db.items.i_tablet, null, NOW).status, 'unverified');
});

test('safety gate: a claim without evidence is downgraded to unverified', () => {
  const db = base();
  const item = db.items.i_rice_crackers; item.variants[0].assessment.evidence = [];
  const d = displayStatus(item, item.variants[0], NOW);
  assert.equal(d.status, 'unverified'); assert.equal(d.reason, 'missing_evidence');
});

test('safety gate: an assessment made for an older formulation does not carry over', () => {
  const db = base();
  const item = db.items.i_rice_crackers; item.variants[0].formulation.id = 'f_rc_pk_v2';   // label changed
  const d = displayStatus(item, item.variants[0], NOW);
  assert.equal(d.status, 'unverified'); assert.equal(d.reason, 'formulation_changed');
});

test('overdue review is flagged without silently changing the verdict', () => {
  const db = base();
  const item = db.items.i_juice;                                  // next_review_at 2026-12-25
  assert.equal(displayStatus(item, null, new Date('2026-12-14')).overdue, false);
  const late = displayStatus(item, null, new Date('2027-01-10'));
  assert.equal(late.overdue, true); assert.equal(late.status, 'conditional');
});

test('sync applies new products, updates and withdrawals in order', () => {
  const { db, log } = applyChanges(base(), feed(), NOW);
  assert.equal(db.cursor, 14);
  assert.ok(db.items.i_flour_blend, 'new product arrived via feed');
  assert.equal(db.items.i_masala.variants[0].assessment.status, 'conditional');
  assert.equal(db.items.i_masala.variants[0].assessment.version, 4);
  assert.deepEqual(log.applied.map(x => x[0]), [11, 12, 13]);
  assert.deepEqual(log.ignored.map(x => x[0]), [14]);             // older entity_version ignored
  assert.equal(log.halted, null);
});

test('sync is idempotent and replaying the feed changes nothing', () => {
  const once = applyChanges(base(), feed(), NOW).db;
  const twice = applyChanges(once, feed(), NOW).db;
  assert.deepEqual(twice.items, once.items);
  assert.equal(twice.cursor, once.cursor);
});

test('withdrawal keeps the record, shows a withdrawal marker, and never displays the old safe status', () => {
  const { db } = applyChanges(base(), feed(), NOW);
  const choc = db.items.i_choc;
  assert.ok(choc, 'record retained, not deleted');
  assert.match(choc.withdrawn.reason, /recall/i);
  assert.equal(summarize(choc, NOW).kind, 'withdrawn');
  const d = displayStatus(choc, choc.variants[0], NOW);
  assert.ok(d.withdrawn); assert.equal(d.status, 'unverified');
  assert.ok(ids(search(db, 'chocolate')).includes('i_choc'), 'still findable so the warning can be seen');
});

test('a change that cannot be applied halts the cursor and requests a full resync', () => {
  const orphan = [{ change_id: 11, entity_type: 'product_assessment', entity_id: 'a_x', operation: 'upsert', entity_version: 1,
    payload: { catalog_item_id: 'i_missing', product_variant_id: 'v_missing', assessment: { status: 'verified_gf', evidence: [{}] } } }];
  const { db, log } = applyChanges(base(), orphan, NOW);
  assert.equal(db.cursor, 10);            // did not advance past what it could not apply
  assert.equal(db.needs_resync, true);
  assert.equal(log.halted, 11);
});

test('city filter hides other cities\' outlets but never hides nationwide packaged products', () => {
  const db = base();
  assert.ok(ids(search(db, 'orange juice', { cityId: 'c_karachi' })).includes('i_juice'));
  assert.ok(!ids(search(db, 'orange juice', { cityId: 'c_lahore' })).includes('i_juice'));
  assert.ok(ids(search(db, 'rice crackers', { cityId: 'c_lahore' })).includes('i_rice_crackers'));
});

test('brand names find individual products; no brand-level status exists', () => {
  const db = base();
  const r = search(db, 'Example Spices');
  assert.deepEqual(ids(r).sort(), ['i_masala', 'i_pakora_mix']);
  for (const b of Object.values(db.brands)) assert.equal(b.status, undefined);
});

test('staleness levels', () => {
  const db = { synced_at: '2026-12-10T00:00:00Z' };
  assert.equal(staleness(db, NOW).level, 'fresh');
  assert.equal(staleness({ synced_at: '2026-12-01T00:00:00Z' }, NOW).level, 'aging');
  assert.equal(staleness({ synced_at: '2026-10-01T00:00:00Z' }, NOW).level, 'stale');
  assert.equal(staleness({ synced_at: null }, NOW).level, 'never');
});

test('Urdu script normalisation unifies common letter variants', () => {
  assert.equal(normalize('كريكرز'), normalize('کریکرز'));
});

test('taxonomy in the bundle is the SQL taxonomy (single source)', () => {
  const sql = readFileSync(new URL('../supabase/migrations/005_taxonomy_seed.sql', import.meta.url), 'utf8');
  for (const c of Object.keys(base().categories)) assert.ok(sql.includes(`('${c}'`), c);
});

import { mergeSnapshot, groupIngredients, checkSnapshot } from '../client/core.js';

test('release refresh: a newer snapshot is adopted, an older or equal one is ignored', () => {
  const local = { ...base(), version: 5 };
  const newer = { ...base(), version: 6, items: { ...base().items } };
  assert.equal(mergeSnapshot(local, newer, NOW).changed, true);
  assert.equal(mergeSnapshot(local, { ...newer, version: 5 }, NOW).changed, false);
  assert.equal(mergeSnapshot(local, { ...newer, version: 4 }, NOW).changed, false);
});

test('release refresh never silently deletes: an item missing from the new snapshot is kept and marked removed', () => {
  const local = { ...base(), version: 5 };
  const remote = { ...base(), version: 6 }; delete remote.items.i_choc;
  const { db, removed } = mergeSnapshot(local, remote, NOW);
  assert.deepEqual(removed, ['i_choc']);
  assert.ok(db.items.i_choc, 'record retained');
  assert.equal(db.items.i_choc.withdrawn.reason_key, 'removed');
  assert.equal(summarize(db.items.i_choc, NOW).kind, 'withdrawn');
  // and an item that was ALREADY withdrawn keeps its original reason
  const w = { ...base(), version: 5 }; w.items.i_choc.withdrawn = { reason: 'Recall', at: '2026-12-01' };
  const r2 = { ...base(), version: 6 }; delete r2.items.i_choc;
  assert.equal(mergeSnapshot(w, r2, NOW).db.items.i_choc.withdrawn.reason, 'Recall');
});

test('release refresh adopts server withdrawals and updated verdicts from the snapshot', () => {
  const local = { ...base(), version: 5 };
  const remote = { ...base(), version: 6 }; remote.items.i_masala.variants[0].assessment.status = 'contains_gluten';
  assert.equal(mergeSnapshot(local, remote, NOW).db.items.i_masala.variants[0].assessment.status, 'contains_gluten');
});

test('ingredient guide groups the dangerous terms first and covers every ingredient', () => {
  const db = base(), groups = groupIngredients(db);
  assert.equal(groups[0].relevance, 'contains_gluten');
  assert.equal(groups.flatMap(g => g.list).length, Object.keys(db.ingredients).length);
  const names = groups[0].list.map(i => i.canonical_name);
  for (const must of ['wheat', 'barley', 'rye', 'atta', 'maida', 'semolina']) assert.ok(names.includes(must), must);
  for (const ing of Object.values(db.ingredients)) assert.ok(ing.note_ur, `${ing.canonical_name} has a draft Urdu note`);
});

test('reviewer-supplied Urdu and Roman Urdu terms resolve correctly', () => {
  const db = base(), hit = (q, id) => search(db, q).ingredients.some(h => h.ingredient.id === id);
  for (const q of ['دیو گندم', 'رئی']) assert.ok(hit(q, 'rye'), q);
  assert.ok(!hit('رئی', 'mustard_seed'), 'رئی (rye) must not find mustard');
  assert.ok(hit('رائی', 'mustard_seed') && !hit('رائی', 'rye'), 'رائی (mustard) must not find rye');
  for (const q of ['soojhi', 'sujhi']) assert.ok(hit(q, 'semolina'), q);
  assert.ok(hit('saviyan', 'seviyan'));
});

test('reviewer comments are reflected in the content', () => {
  const db = base();
  assert.match(db.ingredients.oats.note, /unless the manufacturer label or a recognised food authority confirms/);
  for (const id of ['malt', 'dalia', 'seviyan', 'soy_sauce', 'vinegar', 'modified_starch', 'flavouring', 'seasoning']) {
    assert.match(db.ingredients[id].note, /confirms otherwise, treat it as unconfirmed/, id);
    assert.match(db.ingredients[id].note_ur, /غیر تصدیق شدہ/, id);
  }
  assert.equal(db.ingredients.rye.name_ur, 'رئی / دیو گندم');
  assert.match(db.ingredients.rye.note, /mustard seed/);
});

test('snapshots from the network are validated and can never weaken what the user has', () => {
  const ok = { ...base(), version: 3, channel: 'public', sample: false, review: { medical: true } };
  assert.equal(checkSnapshot(null, ok).ok, true);
  assert.equal(checkSnapshot(ok, { ...ok, version: 4 }).ok, true);
  assert.equal(checkSnapshot(ok, { ...ok, version: 4, channel: 'preview' }).reason, 'channel downgrade');
  assert.equal(checkSnapshot(ok, { ...ok, version: 4, review: { medical: false } }).reason, 'review status downgrade');
  assert.equal(checkSnapshot(ok, { ...ok, schema_version: 2 }).reason, 'unknown schema_version');
  assert.equal(checkSnapshot(ok, { ...ok, version: 'x' }).reason, 'missing version');
  assert.equal(checkSnapshot(ok, { ...ok, items: null }).reason, 'missing items');
  assert.equal(checkSnapshot(ok, '<html>captive portal</html>').ok, false);
  assert.equal(checkSnapshot(ok, { ...ok, sample: true }).reason, 'sample data in a real channel');
  const bad = structuredClone(ok); bad.items.i_masala.variants[0].assessment.evidence = [];
  assert.match(checkSnapshot(ok, bad).reason, /claim without evidence: i_masala/);
});
