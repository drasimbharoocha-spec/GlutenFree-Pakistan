-- pgTAP tests for governance, publication, RLS visibility and search.
-- STATUS: WRITTEN BUT NOT EXECUTED (no PostgreSQL server was available when authored).
-- Run: `supabase start && supabase test db`   (requires Supabase CLI + Docker)
-- Expect to fix fixture details on first run; treat any failure as information, not noise.
begin;
select plan(14);

-- ---------- fixtures (as postgres) ----------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1','researcher@test.local'),
  ('00000000-0000-0000-0000-0000000000b1','food@test.local'),
  ('00000000-0000-0000-0000-0000000000c1','medical@test.local');
insert into public.user_role_assignments (user_id, role) values
  ('00000000-0000-0000-0000-0000000000a1','researcher'),
  ('00000000-0000-0000-0000-0000000000b1','food_reviewer'),
  ('00000000-0000-0000-0000-0000000000c1','medical_reviewer');

insert into public.catalog_items (id, item_type, canonical_name, canonical_name_ur, search_aliases) values
  ('10000000-0000-0000-0000-000000000001','food_product','Sample Biscuit','نمونہ بسکٹ', array['Namuna Biscuit']),
  ('10000000-0000-0000-0000-000000000002','medicine','Sample Tablet', null, '{}');
insert into public.products (catalog_item_id) values
  ('10000000-0000-0000-0000-000000000001'),('10000000-0000-0000-0000-000000000002');
insert into public.product_variants (id, product_id, variant_name, market_country, manufacturing_country, barcode) values
  ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Std','PK','PK','0000000000017');
insert into public.formulations (id, product_variant_id, original_ingredient_text) values
  ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','rice flour, sugar');
insert into public.formulation_ingredients (formulation_id, printed_text, sequence_no) values
  ('30000000-0000-0000-0000-000000000001','rice flour',1);
insert into public.evidence_sources (id, evidence_type, source_title) values
  ('40000000-0000-0000-0000-000000000001','package_label','Sample label photo');
insert into public.safety_assessments (id, catalog_item_id, product_variant_id, status, rationale, review_state, created_by) values
  ('50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','unverified','sample','submitted','00000000-0000-0000-0000-0000000000a1'),
  ('50000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002',null,'unverified','sample','submitted','00000000-0000-0000-0000-0000000000a1'),
  ('50000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','considered_gf','needs evidence','submitted','00000000-0000-0000-0000-0000000000b1');
insert into public.assessment_evidence (assessment_id, evidence_source_id) values
  ('50000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001');

-- ---------- schema-level guards ----------
select throws_ok($$insert into public.product_variants (product_id, variant_name, market_country, manufacturing_country)
   values ('10000000-0000-0000-0000-000000000001','Std','PK','PK')$$, '23505', null,
   'duplicate variant identity is rejected');
select throws_ok($$insert into public.product_variants (product_id, variant_name, market_country, manufacturing_country)
   values ('10000000-0000-0000-0000-000000000002','Std','PK',null), ('10000000-0000-0000-0000-000000000002','Std','PK',null)$$,
   '23505', null, 'duplicate variant with NULL manufacturing country is rejected (NULLS NOT DISTINCT)');
select throws_ok($$insert into public.safety_assessments (catalog_item_id, status, rationale, review_state, created_by)
   values ('10000000-0000-0000-0000-000000000002','unverified','x','submitted',null)$$, '23514', null,
   'submitted assessment without an author is rejected');
select throws_ok($$update public.safety_assessments set review_state='approved' where id='50000000-0000-0000-0000-000000000001'$$,
   'P0001', 'approval/publication is only allowed through publish_assessment()', 'direct approval is blocked');

-- ---------- publication permissions (real auth context) ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select public.publish_assessment('50000000-0000-0000-0000-000000000001','test')$$,
   'P0001', 'reviewer permission required', 'researcher cannot publish');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select throws_ok($$select public.publish_assessment('50000000-0000-0000-0000-000000000003','test')$$,
   'P0001', 'submitter cannot approve own assessment', 'reviewer cannot approve their own submission');
select throws_ok($$select public.publish_assessment('50000000-0000-0000-0000-000000000002','test')$$,
   'P0001', 'medical reviewer permission required for medicines/personal care', 'food reviewer cannot publish a medicine assessment');

select lives_ok($$select public.publish_assessment('50000000-0000-0000-0000-000000000001','verified label photo')$$,
   'food reviewer can publish a researcher-submitted assessment');
reset role;

-- ---------- immutability ----------
select throws_ok($$update public.safety_assessments set status='verified_gf' where id='50000000-0000-0000-0000-000000000001'$$,
   'P0001', 'approved assessments are immutable; submit and publish a new assessment instead',
   'a published assessment cannot be silently edited');

-- ---------- public visibility (anon) ----------
set local role anon;
select is((select count(*)::int from public.catalog_items where id='10000000-0000-0000-0000-000000000001'), 1,
   'anon sees the approved item');
select is((select count(*)::int from public.catalog_items where id='10000000-0000-0000-0000-000000000002'), 0,
   'anon does not see the draft item');
select is((select count(id)::int from public.evidence_sources where id='40000000-0000-0000-0000-000000000001'), 1,
   'anon sees evidence source linked to a published assessment');
select is((select count(*)::int from public.formulation_ingredients), 1, 'anon can read ingredient lines of an approved item');
select is((select catalog_item_id::text from public.search_catalog('نمونہ') limit 1), '10000000-0000-0000-0000-000000000001',
   'Urdu-name search returns the item');
reset role;

select * from finish();
rollback;
