# GlutenFree Pakistan: review pack

Everything in the app that a medical professional or Urdu translator must approve. **Current state after the review of 2026-12-15, with every reviewer comment applied** (see `docs/CHANGES_AFTER_REVIEW_2026-12-15.md`; the signed, commented original is kept there). English and Urdu were drafted by an AI assistant; anything listed under *open_items* in `config/review.json` was changed or added after review and still needs the reviewers' confirmation.

## How to sign off
1. Review the sections below and mark corrections directly in this file (or send an annotated copy).
2. When every correction is applied, the **developer** (not the reviewer) records your name and the date in `config/review.json` and sets the flag to `true`.
3. The public build refuses to run until both the medical and Urdu flags are true with named reviewers.

## A. Medical reviewer

### A1. Questions that need a clinical decision
1. **Oats:** the guide says 'do not assume ordinary oats are safe; require specific sourcing and contamination controls'. Is that the wording you want?
2. **Classed as 'source unknown' (check the product):** vinegar, modified starch, flavouring, seasoning blends. Acceptable, or should any be reclassified?
3. **Classed 'may contain gluten: check the source':** malt (usually barley), dalia (usually cracked wheat), seviyan (usually wheat), soy sauce (usually brewed with wheat). Correct?
4. **Loose / open-sack stock** (atta, besan, daal, chana sold loose) is described as higher cross-contact risk than sealed packs. Agree?
5. **Review intervals** the build enforces (days between reviews): packaged **120**, outlets **45**, medicines/cosmetics **120**. Engineering defaults; please confirm or change in `config/policy.json`.
6. **Evidence rules:** `verified_gf` needs a lab report, manufacturer document or package label; `considered_gf` cannot rest only on social media, retailer listings or consumer reports; medicines/cosmetics need a named medical reviewer. Correct?
7. **Disclaimer text** shown at first launch and in the footer (below). Adequate?

### A2. The five statuses (English / Urdu)

| Status | English label | Definition | اردو |
|---|---|---|---|
| `verified_gf` | Verified gluten-free | Strong evidence for this exact product, market and formulation. | تصدیق شدہ گلوٹن فری: اس خاص پراڈکٹ، مارکیٹ اور ترکیب کے لیے مضبوط شواہد موجود ہیں۔ |
| `considered_gf` | Considered gluten-free | Reliable independent evidence, but no explicit manufacturer gluten-free claim. | گلوٹن فری سمجھا جاتا ہے: قابلِ اعتماد آزاد شواہد ہیں مگر مینوفیکچرر نے گلوٹن فری ہونے کا صاف دعویٰ نہیں کیا۔ |
| `conditional` | Cross-contamination risk | Suitable only if the stated ingredients, preparation or handling conditions are met. | ملاوٹ (کراس کنٹیمینیشن) کا خطرہ: صرف اسی صورت موزوں ہے جب بتائے گئے اجزاء، تیاری یا احتیاطی شرائط پوری ہوں۔ |
| `contains_gluten` | Not suitable: contains gluten | Contains wheat, barley, rye, malt or another confirmed gluten source. | موزوں نہیں: گلوٹن موجود ہے: گندم، جو، رائی، مالٹ یا گلوٹن کا کوئی اور تصدیق شدہ ذریعہ موجود ہے۔ |
| `unverified` | Insufficient information | Not enough evidence to decide. This does NOT mean the item is unsafe. | معلومات ناکافی ہیں: فیصلے کے لیے شواہد کافی نہیں۔ اس کا مطلب یہ نہیں کہ چیز غیر محفوظ ہے۔ |

### A3. Disclaimer, privacy and terms

**EN:** This app is a reference, not medical advice. Always read the pack, and ask your doctor or dietitian about decisions that matter. Never stop a prescribed medicine because of this app.

**UR:** یہ ایپ صرف معلومات کے لیے ہے، طبی مشورہ نہیں۔ ہمیشہ پیک پڑھیں اور اہم فیصلوں کے لیے اپنے ڈاکٹر یا غذائی ماہر سے پوچھیں۔ اس ایپ کی وجہ سے تجویز کردہ دوا ہرگز بند نہ کریں۔

**Medicine note, EN:** Do not stop a prescribed medicine. Ask your pharmacist or the manufacturer to confirm this exact product.

**Medicine note, UR:** تجویز کردہ دوا بند نہ کریں۔ اس خاص پراڈکٹ کی تصدیق کے لیے فارماسسٹ یا مینوفیکچرر سے پوچھیں۔

**Privacy, EN:** This app has no accounts and sends no searches or personal information anywhere. Your language, city, saved items and a copy of the data stay on your phone. The website host may keep ordinary server logs (such as your IP address) when the app is downloaded or updated. There is no advertising and no analytics.

**Terms, EN:** The information is provided free of charge and as it is, without warranty. Product recipes change: always check the pack. This is not medical advice.

*(A lawyer should also review the privacy and terms text.)*

### A4. Ingredient guide (23 entries)

| Ingredient | اردو | Classification | Note (EN) | Note (UR, draft) | Also written as |
|---|---|---|---|---|---|
| wheat | گندم | `contains_gluten` | Wheat and wheat-derived gluten proteins are incompatible with a strict gluten-free diet. | گندم اور گندم سے حاصل ہونے والے گلوٹن پروٹین سخت گلوٹن فری خوراک کے لیے موزوں نہیں۔ | gehun, گندم |
| barley | جو | `contains_gluten` | Barley contains gluten. | جو میں گلوٹن ہوتا ہے۔ | jau, جو |
| rye | رئی / دیو گندم | `contains_gluten` | Rye contains gluten. Do NOT confuse it with rai (رائی), which in Pakistani kitchens means mustard seed. | رئی / دیو گندم (rye) میں گلوٹن ہوتا ہے۔ خبردار: پاکستانی باورچی خانوں میں "رائی" (rai) کا مطلب سرسوں جیسا بیج (mustard seed) ہے، rye نہیں۔ | رئی, دیو گندم |
| malt | مالٹ | `potential_source` | Often barley-derived; source must be established. Unless the manufacturer label or a recognised food authority confirms otherwise, treat it as unconfirmed. | اکثر جو (barley) سے بنتا ہے؛ ماخذ معلوم کرنا ضروری ہے۔ جب تک مینوفیکچرر کے لیبل یا کسی تسلیم شدہ فوڈ اتھارٹی سے تصدیق نہ ہو، اسے غیر تصدیق شدہ سمجھیں۔ | malt |
| oats | جئی | `potential_source` | Requires specific sourcing and contamination controls; do not assume ordinary oats are safe unless the manufacturer label or a recognised food authority confirms they are gluten-free. | خاص ذریعے اور ملاوٹ سے بچاؤ کے انتظامات ضروری ہیں؛ عام جئی کو محفوظ نہ سمجھیں، جب تک مینوفیکچرر کا لیبل یا کوئی تسلیم شدہ فوڈ اتھارٹی اس کے گلوٹن فری ہونے کی تصدیق نہ کرے۔ |  |
| rice | چاول | `naturally_gf_ingredient` | Plain rice is naturally gluten-free; verify processing and product-specific contamination. | سادہ چاول قدرتی طور پر گلوٹن فری ہیں؛ پراسیسنگ اور پراڈکٹ میں ملاوٹ کا امکان دیکھیں۔ | chawal, چاول |
| maize | مکئی | `naturally_gf_ingredient` | Plain maize is naturally gluten-free; verify processing and product-specific contamination. | سادہ مکئی قدرتی طور پر گلوٹن فری ہے؛ پراسیسنگ اور پراڈکٹ میں ملاوٹ کا امکان دیکھیں۔ | makai, مکئی |
| chickpea | چنا | `naturally_gf_ingredient` | Plain chickpea is naturally gluten-free; verify milling and cross-contact. Loose or open-sack stock carries a higher cross-contact risk than sealed packs. | سادہ چنا قدرتی طور پر گلوٹن فری ہے؛ پسائی اور ملاوٹ کا امکان دیکھیں۔ کھلا یا بوری سے تولا ہوا مال سیل بند پیک کے مقابلے میں زیادہ خطرناک ہے۔ | chana, چنا |
| lentil | دال | `naturally_gf_ingredient` | Plain lentils are naturally gluten-free; verify sorting, processing and preparation. Loose or open-sack stock carries a higher cross-contact risk than sealed packs. | سادہ دالیں قدرتی طور پر گلوٹن فری ہیں؛ چھانٹی، پراسیسنگ اور تیاری دیکھیں۔ کھلی دال میں ملاوٹ کا خطرہ سیل بند پیک سے زیادہ ہو سکتا ہے۔ | daal, دال |
| potato | آلو | `naturally_gf_ingredient` | Plain potato is naturally gluten-free; prepared products need separate assessment. | سادہ آلو قدرتی طور پر گلوٹن فری ہے؛ تیار شدہ پراڈکٹس کا الگ جائزہ ضروری ہے۔ | aloo, آلو |
| corn starch | مکئی کا نشاستہ | `naturally_gf_ingredient` | Plain corn starch is naturally gluten-free; source and processing remain relevant. | سادہ مکئی کا نشاستہ قدرتی طور پر گلوٹن فری ہے؛ ماخذ اور پراسیسنگ پھر بھی اہم ہیں۔ |  |
| modified starch | ترمیم شدہ نشاستہ | `unknown` | Botanical source and market-specific labelling must be checked. Unless the manufacturer label or a recognised food authority confirms otherwise, treat it as unconfirmed. | نباتاتی ماخذ اور مارکیٹ کے لیبل کی وضاحت دیکھنا ضروری ہے۔ جب تک مینوفیکچرر کے لیبل یا کسی تسلیم شدہ فوڈ اتھارٹی سے تصدیق نہ ہو، اسے غیر تصدیق شدہ سمجھیں۔ | modified starch |
| flavouring | فلیورنگ | `unknown` | Compound flavourings require manufacturer/source clarification where relevant. Unless the manufacturer label or a recognised food authority confirms otherwise, treat it as unconfirmed. | مرکب فلیورنگ کے لیے مینوفیکچرر سے ماخذ کی وضاحت لینا ضروری ہو سکتا ہے۔ جب تک مینوفیکچرر کے لیبل یا کسی تسلیم شدہ فوڈ اتھارٹی سے تصدیق نہ ہو، اسے غیر تصدیق شدہ سمجھیں۔ | flavouring |
| seasoning | مصالحہ مکس | `unknown` | A blend must be assessed from its exact ingredient and allergen declaration. Unless the manufacturer label or a recognised food authority confirms otherwise, treat it as unconfirmed. | مصالحہ مکس کا جائزہ اس کے اصل اجزاء اور الرجن کے بیان سے ہونا چاہیے۔ جب تک مینوفیکچرر کے لیبل یا کسی تسلیم شدہ فوڈ اتھارٹی سے تصدیق نہ ہو، اسے غیر تصدیق شدہ سمجھیں۔ | masala, مصالحہ |
| vinegar | سرکہ | `unknown` | Source and processing differ; assess the exact product and local labelling. Unless the manufacturer label or a recognised food authority confirms otherwise, treat it as unconfirmed. | ماخذ اور تیاری مختلف ہوتی ہے؛ اس خاص پراڈکٹ اور مقامی لیبل کو دیکھیں۔ جب تک مینوفیکچرر کے لیبل یا کسی تسلیم شدہ فوڈ اتھارٹی سے تصدیق نہ ہو، اسے غیر تصدیق شدہ سمجھیں۔ |  |
| atta | آٹا | `contains_gluten` | Unqualified atta/aata on a Pakistani label means wheat flour. Qualified flours (e.g. chawal ka atta = rice flour, makai ka atta = maize flour) need their own entries. | لیبل پر صرف "آٹا" لکھا ہو تو مراد گندم کا آٹا ہے۔ دوسرے آٹے (مثلاً چاول کا آٹا، مکئی کا آٹا) کا الگ ذکر ہونا چاہیے۔ | atta, aata, آٹا |
| maida | میدہ | `contains_gluten` | Maida is refined wheat flour. | میدہ گندم کا باریک آٹا ہے۔ | maida, میدہ |
| semolina | سوجی | `contains_gluten` | Semolina (suji/sooji) is milled from wheat. | سوجی گندم سے بنتی ہے۔ | soojhi, sujhi, suji, sooji, سوجی |
| dalia | دلیہ | `potential_source` | Dalia usually means cracked wheat but can describe porridge from other grains; establish the grain. Unless the manufacturer label or a recognised food authority confirms otherwise, treat it as unconfirmed. | دلیہ عموماً ٹوٹے ہوئے گندم کو کہتے ہیں مگر دوسرے اناج کا دلیہ بھی ہو سکتا ہے؛ اناج معلوم کریں۔ جب تک مینوفیکچرر کے لیبل یا کسی تسلیم شدہ فوڈ اتھارٹی سے تصدیق نہ ہو، اسے غیر تصدیق شدہ سمجھیں۔ | daliya, dalia, دلیہ |
| seviyan | سویاں | `potential_source` | Seviyan/sewaiyan are usually wheat vermicelli; rice vermicelli exists, so check the exact product. Unless the manufacturer label or a recognised food authority confirms otherwise, treat it as unconfirmed. | سویاں عموماً گندم کی ہوتی ہیں؛ چاول کی سویاں بھی ملتی ہیں، اس لیے خاص پراڈکٹ دیکھیں۔ جب تک مینوفیکچرر کے لیبل یا کسی تسلیم شدہ فوڈ اتھارٹی سے تصدیق نہ ہو، اسے غیر تصدیق شدہ سمجھیں۔ | saviyan, sewaiyan, seviyan, سویاں |
| gram flour | بیسن | `naturally_gf_ingredient` | Plain besan (chickpea flour) is naturally gluten-free; verify milling and that it is not blended with wheat flour. Loose or open-sack stock carries a higher cross-contact risk than sealed packs. | سادہ بیسن (چنے کا آٹا) قدرتی طور پر گلوٹن فری ہے؛ پسائی دیکھیں اور یہ کہ اس میں گندم کا آٹا نہ ملا ہو۔ کھلا بیسن سیل بند پیک سے زیادہ خطرناک ہو سکتا ہے۔ | besan, بیسن |
| soy sauce | سویا ساس | `potential_source` | Soy sauce is commonly brewed with wheat; require a specific gluten-free declaration. Unless the manufacturer label or a recognised food authority confirms otherwise, treat it as unconfirmed. | سویا ساس عموماً گندم سے تیار ہوتی ہے؛ واضح گلوٹن فری بیان کا مطالبہ کریں۔ جب تک مینوفیکچرر کے لیبل یا کسی تسلیم شدہ فوڈ اتھارٹی سے تصدیق نہ ہو، اسے غیر تصدیق شدہ سمجھیں۔ | soy sauce, soya sauce |
| mustard seed | رائی | `naturally_gf_ingredient` | Plain mustard seed (rai) is naturally gluten-free; prepared mustards and pastes need separate assessment. | سادہ رائی (سرسوں جیسا بیج) قدرتی طور پر گلوٹن فری ہے؛ تیار شدہ رائی کے پیسٹ اور ساسز کا الگ جائزہ ضروری ہے۔ | rai, رائی |

## B. Urdu translator

1. **`rye`:** no Urdu name is set. `رائی` (rai) means *mustard seed* in Pakistani kitchens and must not be used for rye. Please supply the correct everyday term, if one exists.
2. Check every Roman Urdu spelling above is one people actually type (e.g. sooji / suji / semolina, daliya / dalia, sewaiyan / seviyan). Add missing spellings.
3. Review the full list of interface strings below. Keep sentences short; the audience includes people reading under stress.
4. Gender-neutral phrasing was used where possible (e.g. 'میں نے پڑھ لیا'). Correct anything unnatural.

### Interface strings

| Key | English | اردو |
|---|---|---|
| `app` | GlutenFree Pakistan | گلوٹن چیک پاکستان |
| `tagline` | Your gluten-free companion | آپ کا گلوٹن فری ساتھی |
| `otherLang` | اردو | English |
| `search` | Search products, brands, ingredients… | پراڈکٹ، برانڈ، جزو تلاش کریں… |
| `city` | City | شہر |
| `allPk` | All Pakistan | پورا پاکستان |
| `tabBrowse` | Browse | براؤز |
| `tabScan` | Scan | اسکین |
| `tabSaved` | Saved | محفوظ |
| `tabAbout` | About | معلومات |
| `sampleBanner` | SAMPLE DATA: these are fictional examples for testing. No real product has been assessed yet. | نمونہ ڈیٹا: یہ جانچ کے لیے فرضی مثالیں ہیں۔ ابھی تک کسی حقیقی پراڈکٹ کا جائزہ نہیں لیا گیا۔ |
| `status_verified_gf` | Verified gluten-free | تصدیق شدہ گلوٹن فری |
| `status_considered_gf` | Considered gluten-free | گلوٹن فری سمجھا جاتا ہے |
| `status_conditional` | Cross-contamination risk | ملاوٹ (کراس کنٹیمینیشن) کا خطرہ |
| `status_contains_gluten` | Not suitable: contains gluten | موزوں نہیں: گلوٹن موجود ہے |
| `status_unverified` | Insufficient information | معلومات ناکافی ہیں |
| `def_verified_gf` | Strong evidence for this exact product, market and formulation. | اس خاص پراڈکٹ، مارکیٹ اور ترکیب کے لیے مضبوط شواہد موجود ہیں۔ |
| `def_considered_gf` | Reliable independent evidence, but no explicit manufacturer gluten-free claim. | قابلِ اعتماد آزاد شواہد ہیں مگر مینوفیکچرر نے گلوٹن فری ہونے کا صاف دعویٰ نہیں کیا۔ |
| `def_conditional` | Suitable only if the stated ingredients, preparation or handling conditions are met. | صرف اسی صورت موزوں ہے جب بتائے گئے اجزاء، تیاری یا احتیاطی شرائط پوری ہوں۔ |
| `def_contains_gluten` | Contains wheat, barley, rye, malt or another confirmed gluten source. | گندم، جو، رائی، مالٹ یا گلوٹن کا کوئی اور تصدیق شدہ ذریعہ موجود ہے۔ |
| `def_unverified` | Not enough evidence to decide. This does NOT mean the item is unsafe. | فیصلے کے لیے شواہد کافی نہیں۔ اس کا مطلب یہ نہیں کہ چیز غیر محفوظ ہے۔ |
| `reason_no_assessment` | No reviewed assessment yet. | ابھی تک اس کا جائزہ نہیں لیا گیا۔ |
| `reason_missing_evidence` | An assessment exists but its evidence is missing, so it is not shown. | جائزہ موجود ہے مگر اس کے شواہد دستیاب نہیں، اس لیے نہیں دکھایا جا رہا۔ |
| `reason_formulation_changed` | The recipe on record changed after this assessment, so it no longer applies. | اس جائزے کے بعد ترکیب بدل گئی ہے، اس لیے یہ جائزہ اب لاگو نہیں۔ |
| `reason_assessment_withdrawn` | This assessment was withdrawn. | یہ جائزہ واپس لے لیا گیا ہے۔ |
| `reason_item_withdrawn` | This entry was withdrawn. | یہ اندراج واپس لے لیا گیا ہے۔ |
| `reason_variant_withdrawn` | This variant was withdrawn. | یہ ویریئنٹ واپس لے لیا گیا ہے۔ |
| `reason_invalid_status` | Unrecognised status. | نامعلوم حیثیت۔ |
| `varies` | Varies by variant | ویریئنٹ کے لحاظ سے مختلف |
| `withdrawn` | Withdrawn | واپس لے لیا گیا |
| `withdrawnOn` | Withdrawn | واپس لیا گیا |
| `overdue` | Review date has passed: re-check before relying on this. | جائزے کی تاریخ گزر چکی ہے۔ بھروسا کرنے سے پہلے دوبارہ تصدیق کریں۔ |
| `discontinued` | Discontinued | بند کر دیا گیا |
| `noResults` | Not found in the database. This does not mean it is safe or unsafe. | ڈیٹابیس میں نہیں ملا۔ اس کا مطلب یہ نہیں کہ یہ محفوظ ہے یا غیر محفوظ۔ |
| `noBarcode` | This barcode is not in the database. That does not mean the product is safe or unsafe. Check the ingredient list on the pack. | یہ بارکوڈ ڈیٹابیس میں نہیں۔ اس کا مطلب یہ نہیں کہ پراڈکٹ محفوظ ہے یا غیر محفوظ۔ پیک پر اجزاء کی فہرست دیکھیں۔ |
| `scanHelp` | Type the number printed under the barcode. Camera scanning is planned for a later version. | بارکوڈ کے نیچے چھپا ہوا نمبر لکھیں۔ کیمرے سے اسکین بعد کے ورژن میں آئے گا۔ |
| `scanBtn` | Look up | تلاش کریں |
| `barcodePh` | Barcode number | بارکوڈ نمبر |
| `ingredient` | Ingredient | جزو |
| `usedIn` | Listed in | ان میں درج ہے |
| `rel_contains_gluten` | Contains gluten | گلوٹن موجود ہے |
| `rel_potential_source` | May contain gluten: check the source | گلوٹن ہو سکتا ہے: ماخذ دیکھیں |
| `rel_naturally_gf_ingredient` | Naturally gluten-free ingredient: preparation still matters | قدرتی طور پر گلوٹن فری جزو: تیاری کا طریقہ پھر بھی اہم ہے |
| `rel_not_gluten_related` | Not gluten related | گلوٹن سے متعلق نہیں |
| `rel_unknown` | Source unknown: check the product | ماخذ معلوم نہیں: پراڈکٹ دیکھیں |
| `madeIn` | Made in | ساخت کا ملک |
| `market` | Market | مارکیٹ |
| `barcode` | Barcode | بارکوڈ |
| `pack` | Pack | پیک |
| `ingredients` | Ingredients (as printed) | اجزاء (جیسے چھپے ہیں) |
| `allergens` | Allergen statement | الرجن کا بیان |
| `claim` | Manufacturer claim | مینوفیکچرر کا دعویٰ |
| `crossContact` | Cross-contact | ملاوٹ کا خطرہ |
| `why` | Why this status | یہ حیثیت کیوں |
| `conditions` | Conditions | شرائط |
| `limitations` | Limitations | حدود |
| `evidence` | Evidence | شواہد |
| `reviewed` | Reviewed | جائزہ |
| `nextReview` | Next review | اگلا جائزہ |
| `noneDeclared` | None recorded | کوئی اندراج نہیں |
| `outlet` | Outlet | آؤٹ لیٹ |
| `address` | Address | پتہ |
| `sharedEq` | Shared equipment | مشترکہ سامان |
| `yes` | Yes | ہاں |
| `no` | No | نہیں |
| `unknown` | Unknown | معلوم نہیں |
| `save` | Save | محفوظ کریں |
| `unsave` | Remove from saved | محفوظ فہرست سے ہٹائیں |
| `savedEmpty` | Nothing saved yet. | ابھی کچھ محفوظ نہیں کیا۔ |
| `back` | Back | واپس |
| `syncNow` | Check for updates | اپ ڈیٹ چیک کریں |
| `syncing` | Checking… | چیک ہو رہا ہے… |
| `synced` | Updated | اپ ڈیٹ ہو گیا |
| `neverSynced` | Not yet updated | ابھی اپ ڈیٹ نہیں ہوا |
| `updatedAgo` | Last updated | آخری اپ ڈیٹ |
| `daysAgo` | days ago | دن پہلے |
| `today` | today | آج |
| `staleWarn` | Your data is old. Connect to the internet and update. | آپ کا ڈیٹا پرانا ہے۔ انٹرنیٹ سے جڑ کر اپ ڈیٹ کریں۔ |
| `agingWarn` | Data is over a week old. | ڈیٹا ایک ہفتے سے پرانا ہے۔ |
| `contentReviewTitle` | Content review | مواد کا جائزہ |
| `tabIngredients` | Ingredients | اجزاء |
| `ackTitle` | Before you start | شروع کرنے سے پہلے |
| `ackBtn` | I have read this | میں نے پڑھ لیا |
| `previewPill` | PREVIEW | پری ویو |
| `devPill` | DEV | ڈویلپمنٹ |
| `reviewMedical` | DRAFT CONTENT: not yet reviewed by a qualified medical professional. Do not rely on it for medical decisions. | مسودہ مواد: ابھی کسی مستند طبی ماہر نے اس کا جائزہ نہیں لیا۔ طبی فیصلوں کے لیے اس پر بھروسا نہ کریں۔ |
| `reviewUrdu` | The Urdu text is a draft awaiting native-speaker review. | اردو متن مسودہ ہے اور ماہرِ زبان کے جائزے کا منتظر ہے۔ |
| `emptyCatalogue` | No products have been reviewed yet. You can already look up ingredients in the Ingredients tab. Products are added only after their evidence has been reviewed. | ابھی کسی پراڈکٹ کا جائزہ مکمل نہیں ہوا۔ آپ اجزاء کے ٹیب میں اجزاء دیکھ سکتے ہیں۔ پراڈکٹس ان کے شواہد کے جائزے کے بعد ہی شامل کی جاتی ہیں۔ |
| `ingGuideIntro` | Terms you may see on Pakistani labels and menus. Always check the exact product. | پاکستانی لیبلز اور مینو پر نظر آنے والے الفاظ۔ ہمیشہ اس خاص پراڈکٹ کو خود دیکھیں۔ |
| `alsoWritten` | Also written as | دوسرے ہجے / نام |
| `report` | Report a problem with this entry | اس اندراج میں غلطی کی اطلاع دیں |
| `reportGeneral` | Report a problem or suggest a product | مسئلے کی اطلاع دیں یا پراڈکٹ تجویز کریں |
| `wr_removed` | Removed from the database. Do not assume it is safe. | ڈیٹابیس سے ہٹا دیا گیا۔ اسے محفوظ نہ سمجھیں۔ |
| `syncSnapshot` | Data updated to the latest version | ڈیٹا تازہ ترین ورژن پر اپ ڈیٹ ہو گیا |
| `syncRejected` | The update was rejected because it did not pass safety checks. Your saved data is unchanged. | اپ ڈیٹ حفاظتی جانچ میں ناکام ہوئی، اس لیے قبول نہیں کی گئی۔ آپ کا محفوظ ڈیٹا جوں کا توں ہے۔ |
| `privacyTitle` | Privacy | رازداری |
| `privacyText` | This app has no accounts and sends no searches or personal information anywhere. Your language, city, saved items and a copy of the data stay on your phone. The website host may keep ordinary server logs (such as your IP address) when the app is downloaded or updated. There is no advertising and no analytics. | اس ایپ میں اکاؤنٹ نہیں ہے اور یہ آپ کی تلاش یا ذاتی معلومات کہیں نہیں بھیجتی۔ آپ کی زبان، شہر، محفوظ کردہ اندراجات اور ڈیٹا کی کاپی آپ کے فون پر ہی رہتی ہے۔ ایپ ڈاؤن لوڈ یا اپ ڈیٹ ہوتے وقت ویب سائٹ کی ہوسٹنگ عام سرور لاگ (مثلاً آئی پی ایڈریس) رکھ سکتی ہے۔ اس میں اشتہارات یا اینالیٹکس نہیں ہیں۔ |
| `termsTitle` | Terms of use | استعمال کی شرائط |
| `termsText` | The information is provided free of charge and as it is, without warranty. Product recipes change: always check the pack. This is not medical advice. | معلومات مفت اور جوں کی توں فراہم کی جاتی ہیں، کسی ضمانت کے بغیر۔ پراڈکٹس کی ترکیب بدلتی رہتی ہے؛ ہمیشہ پیک دیکھیں۔ یہ طبی مشورہ نہیں۔ |
| `englishOnly` | English only | صرف انگریزی میں |
| `syncOk` | changes applied | تبدیلیاں لاگو ہوئیں |
| `syncNone` | Already up to date | پہلے ہی تازہ ہے |
| `syncOffline` | Offline: using your saved data. | انٹرنیٹ نہیں: محفوظ شدہ ڈیٹا استعمال ہو رہا ہے۔ |
| `syncResync` | Some updates could not be applied. A full refresh is needed. | کچھ اپ ڈیٹس لاگو نہیں ہو سکیں۔ مکمل تازہ کاری درکار ہے۔ |
| `offlineReady` | Works offline | آف لائن بھی چلتی ہے |
| `disclaimer` | This app is a reference, not medical advice. Always read the pack, and ask your doctor or dietitian about decisions that matter. Never stop a prescribed medicine because of this app. | یہ ایپ صرف معلومات کے لیے ہے، طبی مشورہ نہیں۔ ہمیشہ پیک پڑھیں اور اہم فیصلوں کے لیے اپنے ڈاکٹر یا غذائی ماہر سے پوچھیں۔ اس ایپ کی وجہ سے تجویز کردہ دوا ہرگز بند نہ کریں۔ |
| `medNote` | Do not stop a prescribed medicine. Ask your pharmacist or the manufacturer to confirm this exact product. | تجویز کردہ دوا بند نہ کریں۔ اس خاص پراڈکٹ کی تصدیق کے لیے فارماسسٹ یا مینوفیکچرر سے پوچھیں۔ |
| `aboutTitle` | How to read the statuses | حیثیتیں کیسے پڑھیں |
| `principles` | Principles | اصول |
| `p1` | Every product, variant, country and recipe is assessed on its own. A brand never gets a blanket tick. | ہر پراڈکٹ، ویریئنٹ، ملک اور ترکیب کا الگ جائزہ لیا جاتا ہے۔ کسی برانڈ کو مجموعی طور پر ٹھیک کا نشان نہیں ملتا۔ |
| `p2` | Unknown is not the same as unsafe. | نامعلوم کا مطلب غیر محفوظ نہیں۔ |
| `p3` | Software finds and flags; people review before anything is published. | سافٹ ویئر تلاش اور نشاندہی کرتا ہے؛ کچھ بھی شائع ہونے سے پہلے انسان جائزہ لیتے ہیں۔ |
| `p4` | Records are never silently deleted: withdrawals stay visible as warnings. | اندراجات خاموشی سے ڈیلیٹ نہیں ہوتے: واپس لیے گئے اندراجات تنبیہ کے طور پر نظر آتے رہتے ہیں۔ |
| `dataVersion` | Data version | ڈیٹا ورژن |
| `recentlyUpdated` | Recently updated | حال ہی میں اپ ڈیٹ |
| `all` | All | سب |
| `itemsFound` | results | نتائج |
| `type_food_product` | Packaged food | پیک شدہ خوراک |
| `type_menu_item` | Restaurant item | ریستوران کی آئٹم |
| `type_street_food` | Street food | اسٹریٹ فوڈ |
| `type_medicine` | Medicine | دوا |
| `type_cosmetic` | Cosmetic | کاسمیٹک |
| `type_personal_care` | Personal care | ذاتی نگہداشت |
| `ev_lab_report` | Laboratory report | لیبارٹری رپورٹ |
| `ev_manufacturer_document` | Manufacturer document | مینوفیکچرر کی دستاویز |
| `ev_package_label` | Package label | پیک کا لیبل |
| `ev_qualified_professional` | Qualified professional | مستند ماہر |
| `ev_celiac_organisation` | Celiac organisation | سیلیک تنظیم |
| `ev_community_resource` | Community resource | کمیونٹی کا ذریعہ |
| `ev_public_social_media` | Public social media | عوامی سوشل میڈیا |
| `ev_retailer_listing` | Retailer listing | دکاندار کی فہرست |
| `ev_consumer_report` | Consumer report | صارف کی رپورٹ |
| `ev_other` | Other | دیگر |
| `c_PK` | Pakistan | پاکستان |
| `c_MY` | Malaysia | ملائیشیا |
| `c_US` | USA | امریکہ |
| `c_IN` | India | بھارت |
| `c_GB` | UK | برطانیہ |

Urdu keys missing: none.

## C. Sign-off record (to be completed by the developer in `config/review.json`)

| Role | Name and credentials | Date | Comments |
|---|---|---|---|
| Medical reviewer | Confidential medical reviewer; identity and credentials withheld at the reviewer's request | 2026-12-15 | signed approval held by: Dr. Asim Bharoocha (project owner); signed approval held offline |
| Urdu reviewer | Dr. Asim Bharoocha (writer, author, translator) | 2026-12-15 | |

### Open items still to confirm

- Review-pack questions A1.5 (review intervals: 120/45/120 days) and A1.7 (disclaimer wording) had no reviewer comment. Defaults kept; please confirm.
- The status 'conditional' is now DISPLAYED as 'Cross-contamination risk' (reviewer request). Its definition text was left unchanged: please confirm the label and definition read well together.
- New wording added after review, to confirm with the reviewers: the ingredient-note sentence 'unless the manufacturer label or a recognised food authority confirms otherwise', the Urdu label for the renamed status, the 'Content review' statement, and the verified_gf importer rule (manufacturer claim or certified label suffices).
- The comment 'Sufficient as per Pakistani law' on the privacy/terms text is recorded, but it is not a lawyer's review.
- Rekhta's dictionary glosses دیو گندم as 'Ergot of Rye' (the fungus-infected grain), and رئی differs from رائی (mustard seed) by one letter: confirm both are the best everyday terms for rye.
