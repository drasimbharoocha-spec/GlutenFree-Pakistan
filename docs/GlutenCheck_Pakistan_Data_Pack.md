# GlutenCheck Pakistan — Project Data Pack

**Purpose:** Portable project handover and build specification.  
**Product:** GlutenCheck Pakistan  
**Initial platform:** Android  
**Initial market:** Pakistan, with international product coverage  
**Document status:** Agreed product scope and architecture; implementation has begun.  
**Important:** This document records product requirements and design decisions. It does not claim that any product, restaurant, medicine or cosmetic has been verified gluten-free.

---

## 1. Product mission

Build a Pakistan-first, offline-capable celiac food and product intelligence platform. Help people with celiac disease and gluten-related dietary restrictions make informed decisions about packaged foods, restaurants, street food, medicines, cosmetics and everyday life.

This is not merely a restaurant directory or a list of products carrying a gluten-free label. It is a product-level, evidence-led reference system that makes uncertainty visible.

### Core principles

- Classify the **individual product, variant, country of manufacture and formulation**, never an entire brand by default.
- Distinguish **Verified GF** from **considered GF**, **conditional**, **contains gluten/not suitable**, and **unverified**.
- “No gluten ingredient found” is not the same as verified gluten-free.
- Unknown does not mean unsafe; it means evidence is insufficient.
- A naturally gluten-free ingredient does not guarantee safe restaurant or street-food preparation.
- Social-media claims and consumer anecdotes are leads/evidence, not automatic proof.
- AI may discover, extract, compare and flag. Qualified human reviewers approve safety classifications and medical content.
- Preserve formulation, assessment and correction history. Never silently overwrite a safety-critical decision.
- News does not automatically change a product's safety assessment; it may create a verification task.
- The app must remain useful offline.

---

## 2. Approved scope

### Main product sections

1. **Food & Grocery Products**
   - Packaged foods, snacks, chocolates, sweets, sauces, condiments, dairy, drinks, frozen foods, baking products, flours, grains, pulses, spices and ingredients.
   - Pakistani and imported products.
   - Exact product, size, flavour, manufacturing country and formulation variants.

2. **Restaurants & Outlets**
   - Restaurants, cafes, bakeries, dessert shops, ice cream parlours, juice bars, supermarkets and specialist GF outlets.
   - Branch-level records; an outlet chain is not automatically safe.
   - Individual menu items and preparation conditions, not blanket restaurant labels.
   - Include suitable choices in ordinary outlets where evidence supports them.

3. **Street Food & Market Food**
   - City-specific market/street foods and practical ordering variations.
   - Distinguish ingredient suitability from preparation/cross-contact risk.
   - Record the exact vendor/market and date when possible.

4. **Medicines & Personal Care**
   - Medicines assessed by exact manufacturer, formulation and excipients.
   - Toothpaste, cosmetics and personal-care products.
   - For cosmetics, distinguish topical exposure from likely ingestion, especially lip products.
   - Never advise users to stop prescribed medicines because gluten status is uncertain. Direct them to a pharmacist/manufacturer/clinician for an exact formulation check.

5. **Product Scanner & Search**
   - Search by product name, brand, barcode, ingredients, category, city, English, Urdu and Roman Urdu aliases.
   - Camera label capture and OCR.
   - Display extracted text and allow correction before matching.

6. **Learning & Recipes**
   - Diagnosis basics, first steps after diagnosis, label reading, ingredient substitutions, recipes, eating out, accidental exposure guidance and practical life resources.
   - Medical content reviewed by qualified professionals.

7. **News & Updates**
   - Pakistan and international news, research, product launches, manufacturer updates, recalls, restaurant openings, blogs, events, regulations and community pulse.
   - Clearly distinguish verified reporting, research updates and community opinion.
   - Link to original sources; write original summaries and Urdu translations rather than republishing articles.

8. **My Gluten-Free Life**
   - Saved products, favourites, shopping lists, saved articles and optional user reports.

### Geographic coverage

- Initial focus: Pakistan, country-wide taxonomy and city structure.
- Populate data progressively; do not restrict the database design to Karachi.
- International products must preserve manufacturing country/market and exact formulation differences.

---

## 3. Safety classification model

Use these five public-facing statuses:

| Status | Meaning |
|---|---|
| `verified_gf` | Strong evidence supports gluten-free status under the applicable standard, with identity and formulation sufficiently established. |
| `considered_gf` | Evidence supports suitability, but the manufacturer has not explicitly claimed GF or the evidence does not meet the verified threshold. |
| `conditional` | Potentially suitable only if specified ingredients, preparation or handling conditions are met. |
| `contains_gluten` | Gluten-containing ingredient or reliable evidence makes it unsuitable. |
| `unverified` | Insufficient, conflicting, stale or identity-uncertain evidence. |

Every assessment must capture, where applicable:
- Product identity confidence
- Exact market/manufacturing origin
- Formulation version and effective date
- Ingredient list and ingredient interpretation
- Allergen declaration
- Manufacturer gluten-free claim
- Cross-contact/shared-line information
- Laboratory evidence and method, if available
- Source quality and evidence date
- Reviewer and review date
- Next review date
- Explicit limitations and conditions

Do not infer gluten-free status merely because a label has no wheat warning. Do not confuse a wheat-free claim with a gluten-free claim. Apply relevant local/international standards only after checking the actual applicable source and context; the Codex 20 mg/kg (20 ppm) criterion is a reference point, not a substitute for a documented assessment policy.

### Evidence source hierarchy (guidance, not an automatic score)

1. Accredited laboratory report tied to the exact product/lot and method
2. Current manufacturer specification or written confirmation for exact product/market
3. Clear current package photographs, full ingredients and allergen declaration
4. Qualified celiac specialist/dietitian or relevant medical professional
5. Established celiac organisation or credible specialist resource
6. Credible community-maintained resource with traceable evidence
7. Public social media or public discussion
8. Retailer/distributor listing
9. Individual consumer anecdote

Source ranking is contextual. A laboratory result for an unrelated batch or a manufacturer statement for another country's formulation is not decisive. Record conflicts rather than hiding them.

### Human review requirements

- AI/researcher can submit a candidate and evidence.
- A reviewer must approve publication.
- The person who submitted an assessment must not approve their own unreviewed assessment.
- Medical and educational claims require qualified medical review.
- Enforce permissions server-side, not only in the admin UI.

---

## 4. OCR and scanning decision (approved)

**Default:** On-device English OCR and barcode scanning.  
**Fallback:** Optional online OCR for Urdu/Arabic-script labels, poor-quality images or low-confidence extraction.

Implementation guidance:
- Android: Google ML Kit Text Recognition for Latin-script labels; ML Kit Barcode Scanning.
- Prefer the unbundled model where appropriate to keep APK size down; account for model availability/download.
- Crop to the label area and resize sensibly before OCR.
- Show extracted text for user correction.
- Match against local Room database first.
- Online OCR is optional and requires user/network consent as appropriate.
- Do not upload every scan by default.
- Do not retain original photos unless the user explicitly submits them.
- OCR reads text; it does not decide safety.
- If OCR is incomplete or uncertain, show “could not read reliably” rather than a safety result.
- Urdu OCR provider/model must be evaluated with real Pakistani packaging before selection. Do not promise Urdu OCR reliability until tested.

---

## 5. Technical architecture

### Three connected products

1. **GlutenCheck Android** — consumer app.
2. **GlutenCheck Intelligence** — research, discovery, comparison and scheduled verification engine.
3. **GlutenCheck Admin** — editorial/review dashboard.

### Stack

| Layer | Choice |
|---|---|
| Android | Kotlin |
| UI | Jetpack Compose |
| Architecture | MVVM + repository |
| Local database | Room / SQLite |
| Backend database | PostgreSQL |
| Backend platform | Supabase |
| Authentication | Supabase Auth |
| File/image storage | Supabase Storage |
| Sync scheduling | WorkManager |
| OCR | ML Kit Text Recognition (on-device) |
| Barcode | ML Kit Barcode Scanning |
| Admin | Next.js |
| Push notifications | Firebase Cloud Messaging |
| Scheduled research | Backend scheduled workers |

Avoid microservices and Kubernetes at the beginning.

### Source of truth

- PostgreSQL is authoritative for published records.
- Android Room is the local offline read database.
- Admin is the controlled publishing interface.
- The Android app must never directly publish or alter authoritative safety assessments.
- Future web/iOS clients can reuse the same backend.

### Offline data packages

- Core taxonomy, status definitions, ingredient aliases
- Pakistani packaged products
- International products
- Cities and businesses
- Street food
- Learning and recipes
- News
- Images downloaded in compressed batches or on demand

Text/search data should be broad and offline. Images should be optional and bandwidth-aware (WebP thumbnails, larger images on demand, Wi-Fi-only setting).

---

## 6. Data model — conceptual entities

### Catalogue and identity
- `cities`
- `brands`
- `manufacturers`
- `catalog_categories`
- `catalog_items`
- `products`
- `product_variants`
- `product_origins`
- `product_availability`
- `formulations`
- `ingredients`
- `ingredient_aliases`
- `formulation_ingredients`
- `allergen_declarations`
- `label_claims`

### Evidence and assessment
- `evidence_sources`
- `evidence_documents`
- `evidence_observations`
- `safety_assessments`
- `assessment_evidence`
- `assessment_history`
- `verification_schedule`
- `change_alerts`
- `catalog_images`

### Places and prepared food
- `businesses`
- `business_branches`
- `menu_items`
- `menu_item_ingredients`
- `preparation_conditions`
- `business_verifications`
- `business_hours`

### Medicines and cosmetics
- `medicines`
- `medicine_variants`
- `medicine_formulations`
- `cosmetics`
- `cosmetic_variants`
- `exposure_assessments`

### Editorial content and news
- `articles`
- `article_translations`
- `recipes`
- `recipe_ingredients`
- `recipe_instructions`
- `medical_references`
- `content_reviews`
- `news_articles`
- `news_publishers`
- `news_topics`
- `news_article_topics`
- `news_translations`
- `news_regions`
- `news_sources`
- `news_editorial_reviews`
- `news_alerts`
- `community_posts`
- `saved_articles`

### Users, governance and sync
- `user_reports`
- `user_profiles`
- `reviewer_roles`
- `audit_logs`
- `database_changes`

### Key relationships
- One brand → many catalogue items/products.
- One product → many variants.
- One variant → many formulation versions over time.
- One formulation → many ingredients.
- One assessment → multiple supporting evidence records.
- A branch can have multiple menu items; assessments attach to the exact menu item and preparation conditions.
- Product/medicine/cosmetic identity is separate from a particular formulation and market.
- Keep old formulations and assessments for traceability.

---

## 7. Offline sync contract

Each published change should include:
- Monotonic or globally unique change ID
- Entity type and entity ID
- Operation: insert/update/deactivate/withdraw
- Entity version
- Published timestamp
- Payload or fetch reference
- Minimum app version, if needed

Client stores a sync cursor and applies changes idempotently. Use tombstones/withdrawal records rather than silently deleting. Critical safety changes can trigger FCM; ordinary updates use WorkManager. The app must show when its local data was last updated and warn if a safety-critical record is stale or withdrawn.

Barcode identifies a product variant, not necessarily the current formulation. A scan must compare market/origin and packaging/formulation identity.

---

## 8. Research and maintenance operations

### Discovery-to-publication workflow

Discover → collect evidence → capture source and date → extract label/claims → identify exact variant and market → compare with existing formulation → submit candidate → human review → approve or mark unverified/request more evidence → publish → sync.

### Monthly checks
- Product ingredients/allergen declarations and manufacturer updates
- Imported variants and market-specific differences
- Restaurant branch status and menu/preparation changes
- Bakery availability
- Medicine and personal-care formulation checks
- User corrections and source reliability

### Every 60 days
- New Pakistani/imported product launches
- New GF brands and product variants
- New outlets/bakeries/ice cream/dessert options
- Flour, baking and ingredient alternatives
- New medicine and personal-care variants

### Immediate triggers
- Recall or withdrawal
- Formulation/ingredient change
- User submits a conflicting label
- Restaurant closure or preparation change
- New evidence that invalidates an assessment

### News operations
- Daily discovery of relevant public sources
- Deduplicate, classify, assess source quality and route for editorial review
- Weekly community pulse review
- Monthly source quality review
- Breaking manufacturer/recall alerts handled promptly
- Community opinion is clearly labelled and never treated as verified reporting

Use public/authorised sources and respect platform restrictions. Do not scrape private Facebook groups or closed communities.

---

## 9. Admin roles and permissions

- Super Admin
- Researcher
- Food Reviewer
- Medical Reviewer
- Location Reviewer
- Translator
- Community Moderator

Researcher may submit evidence/candidates but cannot publish their own unreviewed safety assessment. Review and publishing permissions must be enforced in database/backend policy and audited.

### Admin review screen should show
- Exact identity and variant
- Market/manufacturing country
- Current and previous formulations
- Ingredients as printed and normalized interpretation
- Allergen statement
- Manufacturer claim
- Cross-contact statement
- Evidence list with source/date/type
- Conflicts and missing evidence
- Proposed status and rationale
- Reviewer, decision date and next review date
- Change history

---

## 10. Android experience

### Home
- Search
- City selector
- English/Urdu switch
- Scan product
- Food/products
- Where to eat
- Learn and cook
- News & Updates
- My Gluten-Free Life
- Recently updated

### Search
- English, Urdu, Roman Urdu, aliases and common misspellings
- Product/brand/ingredient/barcode/category/city
- Filter by type and status
- Local-first search with optional online expansion

### Product detail
- Product and packaging images
- Brand, exact name, country/market, variant, pack size, barcode
- Ingredients and allergen declaration
- Manufacturer claim
- Status with evidence and limitations
- Last checked, reviewer and history
- Report mismatch

### Business/menu detail
- Exact branch
- Exact item(s) assessed
- Preparation conditions
- Shared equipment/oil/surfaces and cross-contact notes
- Date checked and evidence
- No blanket safety badge for a chain unless every branch/item has evidence.

---

## 11. Initial research targets (not verified)

Potential initial Pakistani research targets include Shan, National, Mehran, Malka, Jazaa, Ghiza, Syed and Raena. These are research targets only; no brand or product is pre-approved.

Prioritise:
1. Packaged Pakistani foods
2. Spices, ingredients and baking products
3. Restaurants and street food
4. Medicines and personal care
5. Imported/international products

Do not publish product-level classifications until exact labels/formulations and evidence have been checked.

---

## 12. Development phases

1. Finalise schema, taxonomy, constraints and safety policy.
2. Build Supabase migrations, access control and publishing workflow.
3. Build Next.js admin dashboard and reviewer roles.
4. Build initial Pakistani product catalogue with evidence.
5. Build restaurant, outlet and street-food data.
6. Build Android foundation and design system.
7. Implement Room database, offline search and sync.
8. Implement barcode and on-device OCR; evaluate Urdu fallback.
9. Add bilingual content and learning/recipes.
10. Add research/update engine and News & Updates.
11. Test with celiac users and qualified reviewers; pilot and Play Store release.

### Quality metrics
- Verified-entry percentage
- Evidence completeness
- Variant/origin accuracy
- Expired verification rate
- Correction rate
- Branch/menu verification rate
- Image coverage
- Urdu coverage
- Offline coverage

Raw catalogue size is not the primary success metric.

---

## 13. Immediate build status and next tasks

The first implementation package should include:
- Versioned Supabase SQL migrations
- Core normalized schema
- Initial taxonomy/seed data
- RLS and role enforcement
- Publishing and audit workflow
- Sync change feed
- Android project skeleton
- Admin project skeleton
- Test fixtures and migration validation

**Do not claim production readiness** until schema migrations are applied and tested, RLS is verified, publishing workflow is enforced, Android sync is tested offline, and qualified reviewers have validated safety policy and content.

---

## 14. Handover prompt for another account/system

Copy and paste this prompt with this file attached:

> Continue building **GlutenCheck Pakistan** from the attached project data pack. Treat it as the authoritative product specification and preserve all agreed decisions. Do not restart discovery or ask me to repeat the scope. First inspect the existing repository/files and identify what is implemented versus only specified. Then continue from the latest completed build artifact. Build actual working code and migrations, not another high-level plan. Never invent gluten-free product classifications. Product safety must be exact-variant, exact-market, evidence-led and human-reviewed. Keep PostgreSQL/Supabase authoritative and Android Room offline-first. OCR defaults to on-device English ML Kit plus barcode scanning, with optional online fallback for Urdu/difficult labels. Report completed files, tests run, failures and the next concrete task. Do not claim anything was built or tested unless it actually was.

---

## 15. Known implementation caveats

- The initial SQL migration bundle is a foundation, not a complete production system.
- RLS policies need deployment-specific verification and tests before public launch.
- Urdu OCR provider selection requires a benchmark using actual Pakistani packaging.
- Food-safety thresholds and local regulatory claims require authoritative source review.
- Product and outlet records in seed data are taxonomy examples only, not safety endorsements.
- Privacy, consent, image retention, copyright and public-source terms need implementation review.
