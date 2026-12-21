-- Migration 005: neutral category taxonomy and language aliases.
-- This migration seeds classification vocabulary only, never product verdicts.

insert into public.catalog_categories(code,name,name_ur,applies_to,sort_order) values
('food','Food & Grocery','خوراک اور گروسری',array['food_product']::public.catalog_item_type[],10),
('snacks','Snacks','نمکو اور اسنیکس',array['food_product']::public.catalog_item_type[],20),
('chocolate_sweets','Chocolate & Sweets','چاکلیٹ اور مٹھائیاں',array['food_product']::public.catalog_item_type[],30),
('dairy','Dairy','دودھ اور ڈیری',array['food_product']::public.catalog_item_type[],40),
('beverages','Beverages','مشروبات',array['food_product']::public.catalog_item_type[],50),
('sauces_condiments','Sauces & Condiments','ساسز اور مصالحہ جات',array['food_product']::public.catalog_item_type[],60),
('spices','Spices','مصالحے',array['food_product','ingredient']::public.catalog_item_type[],70),
('flours_baking','Flours & Baking','آٹا اور بیکنگ',array['food_product','ingredient']::public.catalog_item_type[],80),
('grains_pulses','Grains & Pulses','اناج اور دالیں',array['food_product','ingredient']::public.catalog_item_type[],90),
('frozen_food','Frozen Food','منجمد خوراک',array['food_product']::public.catalog_item_type[],100),
('restaurant','Restaurants','ریستوران',array['menu_item']::public.catalog_item_type[],110),
('bakery','Bakeries','بیکریاں',array['menu_item']::public.catalog_item_type[],120),
('desserts_icecream','Desserts & Ice Cream','میٹھے اور آئس کریم',array['menu_item','food_product']::public.catalog_item_type[],130),
('street_food','Street Food','اسٹریٹ فوڈ',array['street_food','menu_item']::public.catalog_item_type[],140),
('medicine','Medicines','ادویات',array['medicine']::public.catalog_item_type[],150),
('oral_care','Oral Care','منہ اور دانتوں کی نگہداشت',array['personal_care']::public.catalog_item_type[],160),
('cosmetics','Cosmetics','کاسمیٹکس',array['cosmetic']::public.catalog_item_type[],170),
('personal_care','Personal Care','ذاتی نگہداشت',array['personal_care']::public.catalog_item_type[],180)
on conflict (code) do nothing;

insert into public.ingredients(canonical_name,name_ur,gluten_relevance,interpretation_notes) values
('wheat','گندم','contains_gluten','Wheat and wheat-derived gluten proteins are incompatible with a strict gluten-free diet.'),
('barley','جو','contains_gluten','Barley contains gluten.'),
('rye','رئی / دیو گندم','contains_gluten','Rye contains gluten. Do NOT confuse it with rai (رائی), which in Pakistani kitchens means mustard seed.'),
('malt','مالٹ','potential_source','Often barley-derived; source must be established. Unless the manufacturer label or a recognised food authority confirms otherwise, treat it as unconfirmed.'),
('oats','جئی','potential_source','Requires specific sourcing and contamination controls; do not assume ordinary oats are safe unless the manufacturer label or a recognised food authority confirms they are gluten-free.'),
('rice','چاول','naturally_gf_ingredient','Plain rice is naturally gluten-free; verify processing and product-specific contamination.'),
('maize','مکئی','naturally_gf_ingredient','Plain maize is naturally gluten-free; verify processing and product-specific contamination.'),
('chickpea','چنا','naturally_gf_ingredient','Plain chickpea is naturally gluten-free; verify milling and cross-contact. Loose or open-sack stock carries a higher cross-contact risk than sealed packs.'),
('lentil','دال','naturally_gf_ingredient','Plain lentils are naturally gluten-free; verify sorting, processing and preparation. Loose or open-sack stock carries a higher cross-contact risk than sealed packs.'),
('potato','آلو','naturally_gf_ingredient','Plain potato is naturally gluten-free; prepared products need separate assessment.'),
('corn_starch','مکئی کا نشاستہ','naturally_gf_ingredient','Plain corn starch is naturally gluten-free; source and processing remain relevant.'),
('modified_starch','ترمیم شدہ نشاستہ','unknown','Botanical source and market-specific labelling must be checked. Unless the manufacturer label or a recognised food authority confirms otherwise, treat it as unconfirmed.'),
('flavouring','فلیورنگ','unknown','Compound flavourings require manufacturer/source clarification where relevant. Unless the manufacturer label or a recognised food authority confirms otherwise, treat it as unconfirmed.'),
('seasoning','مصالحہ مکس','unknown','A blend must be assessed from its exact ingredient and allergen declaration. Unless the manufacturer label or a recognised food authority confirms otherwise, treat it as unconfirmed.'),
('vinegar','سرکہ','unknown','Source and processing differ; assess the exact product and local labelling. Unless the manufacturer label or a recognised food authority confirms otherwise, treat it as unconfirmed.'),
('atta','آٹا','contains_gluten','Unqualified atta/aata on a Pakistani label means wheat flour. Qualified flours (e.g. chawal ka atta = rice flour, makai ka atta = maize flour) need their own entries.'),
('maida','میدہ','contains_gluten','Maida is refined wheat flour.'),
('semolina','سوجی','contains_gluten','Semolina (suji/sooji) is milled from wheat.'),
('dalia','دلیہ','potential_source','Dalia usually means cracked wheat but can describe porridge from other grains; establish the grain. Unless the manufacturer label or a recognised food authority confirms otherwise, treat it as unconfirmed.'),
('seviyan','سویاں','potential_source','Seviyan/sewaiyan are usually wheat vermicelli; rice vermicelli exists, so check the exact product. Unless the manufacturer label or a recognised food authority confirms otherwise, treat it as unconfirmed.'),
('gram_flour','بیسن','naturally_gf_ingredient','Plain besan (chickpea flour) is naturally gluten-free; verify milling and that it is not blended with wheat flour. Loose or open-sack stock carries a higher cross-contact risk than sealed packs.'),
('soy_sauce','سویا ساس','potential_source','Soy sauce is commonly brewed with wheat; require a specific gluten-free declaration. Unless the manufacturer label or a recognised food authority confirms otherwise, treat it as unconfirmed.'),
('mustard_seed','رائی','naturally_gf_ingredient','Plain mustard seed (rai) is naturally gluten-free; prepared mustards and pastes need separate assessment.')
on conflict (canonical_name) do nothing;

insert into public.ingredient_aliases(ingredient_id,alias,language_code,script)
select i.id, v.alias, v.lang, v.script
from (values
('wheat','gehun','ur-Latn','Latin'),('wheat','گندم','ur','Arabic'),
('barley','jau','ur-Latn','Latin'),('barley','جو','ur','Arabic'),
('malt','malt','en','Latin'),
('rice','chawal','ur-Latn','Latin'),('rice','چاول','ur','Arabic'),
('maize','makai','ur-Latn','Latin'),('maize','مکئی','ur','Arabic'),
('chickpea','chana','ur-Latn','Latin'),('chickpea','چنا','ur','Arabic'),
('lentil','daal','ur-Latn','Latin'),('lentil','دال','ur','Arabic'),
('potato','aloo','ur-Latn','Latin'),('potato','آلو','ur','Arabic'),
('modified_starch','modified starch','en','Latin'),('flavouring','flavouring','en','Latin'),
('seasoning','masala','ur-Latn','Latin'),('seasoning','مصالحہ','ur','Arabic'),
('atta','atta','ur-Latn','Latin'),('atta','aata','ur-Latn','Latin'),('atta','آٹا','ur','Arabic'),
('maida','maida','ur-Latn','Latin'),('maida','میدہ','ur','Arabic'),
('semolina','soojhi','ur-Latn','Latin'),('semolina','sujhi','ur-Latn','Latin'),('semolina','suji','ur-Latn','Latin'),('semolina','sooji','ur-Latn','Latin'),('semolina','سوجی','ur','Arabic'),
('dalia','daliya','ur-Latn','Latin'),('dalia','dalia','ur-Latn','Latin'),('dalia','دلیہ','ur','Arabic'),
('seviyan','saviyan','ur-Latn','Latin'),('seviyan','sewaiyan','ur-Latn','Latin'),('seviyan','seviyan','ur-Latn','Latin'),('seviyan','سویاں','ur','Arabic'),
('gram_flour','besan','ur-Latn','Latin'),('gram_flour','بیسن','ur','Arabic'),
('soy_sauce','soy sauce','en','Latin'),('soy_sauce','soya sauce','en','Latin'),
('rye','رئی','ur','Arabic'),('rye','دیو گندم','ur','Arabic'),('mustard_seed','rai','ur-Latn','Latin'),('mustard_seed','رائی','ur','Arabic')
) as v(ingredient,alias,lang,script)
join public.ingredients i on i.canonical_name = v.ingredient
on conflict (alias,language_code) do nothing;
