// Recipe-specific, experimental flour-blend calculator.
// Ratios are kitchen starting points, not tested or certified recipes.
const TEXT = {
  en: {
    eyebrow: 'THE PAKISTANI KITCHEN TOOLKIT',
    title: 'Flour mix calculator',
    intro: 'Choose what you are making. Enter the quantity from your recipe and get a scaled starting blend by weight.',
    choose: 'What are you making?',
    amount: 'Original flour or sooji quantity',
    amountHelp: 'Enter 100–5,000 grams. The calculator scales dry ingredients only.',
    calculate: 'Calculate my blend',
    result: 'Your starting blend',
    ingredient: 'Ingredient',
    share: 'Mix share',
    weight: 'Weigh out',
    total: 'Total blend',
    grams: 'g',
    empty: 'Choose a use and calculate to see the ingredient weights.',
    invalid: 'Enter a quantity between 100 and 5,000 grams.',
    rounded: 'Weights are rounded to whole grams; the displayed amounts add up to your entered total.',
    warning: 'These are experimental kitchen starting ratios, not tested or certified recipes. Texture, hydration and cooking time will vary. Try a small batch before serving or relying on the result.',
    safety: 'Celiac safety: rice, jowar, starches and besan are naturally gluten-free, but milling and packing can introduce gluten. Use verified gluten-free packs and avoid shared mills or open bins.',
    options: {
      roti: ['Roti / paratha', 'Flexible dough needs a binder.'],
      baking: ['Cake / cookies', 'A light starch-based baking blend.'],
      coating: ['Crispy coating', 'For pakora, cutlets and fried foods.'],
      sooji: ['Sooji-style dish', 'A coarse rice-rava alternative.']
    },
    ingredients: {
      rice: 'Fine rice flour',
      jowar: 'Jowar (sorghum) flour',
      tapioca: 'Tapioca starch',
      potato: 'Potato starch',
      psyllium: 'Psyllium husk powder',
      corn: 'Corn starch (not maize flour)',
      besan: 'Besan (chickpea flour)',
      riceRava: 'Coarse rice rava'
    },
    notes: {
      roti: 'Psyllium helps bind the dough and absorbs water. Add liquid gradually; allow the dough to rest before rolling.',
      baking: 'Use finely milled rice flour. This blend is a starting point for simple cakes and cookies, not a promise for yeast breads or laminated pastry.',
      coating: 'A crisp-style coating for pakora, cutlets and fried foods. Add salt and spices separately.',
      sooji: 'Use coarse rice rava, not fine rice flour. Texture is similar, but cooking time and liquid may differ; test a small batch.'
    }
  },
  ur: {
    eyebrow: 'پاکستانی کچن ٹول کٹ',
    title: 'آٹے کے مکس کا کیلکولیٹر',
    intro: 'پہلے منتخب کریں کہ کیا بنانا ہے۔ ترکیب میں دی گئی مقدار درج کریں اور وزن کے حساب سے متبادل مکس دیکھیں۔',
    choose: 'آپ کیا بنا رہے ہیں؟',
    amount: 'اصل آٹے یا سوجی کی مقدار',
    amountHelp: '100 سے 5,000 گرام درج کریں۔ کیلکولیٹر صرف خشک اجزاء کا وزن نکالتا ہے۔',
    calculate: 'مکس کی مقدار نکالیں',
    result: 'آپ کا ابتدائی مکس',
    ingredient: 'اجزاء',
    share: 'تناسب',
    weight: 'مقدار',
    total: 'کل مکس',
    grams: 'گرام',
    empty: 'مکس دیکھنے کے لیے استعمال منتخب کریں اور مقدار درج کرکے کیلکولیٹ کریں۔',
    invalid: '100 سے 5,000 گرام کے درمیان مقدار درج کریں۔',
    rounded: 'وزن پورے گرام میں کیا گیا ہے؛ تمام مقداروں کا مجموعہ آپ کی درج کردہ مقدار کے برابر ہے۔',
    warning: 'یہ تجرباتی کچن تناسب ہیں، آزمودہ یا تصدیق شدہ ترکیبیں نہیں۔ ساخت، پانی اور پکنے کا وقت مختلف ہو سکتا ہے۔ استعمال سے پہلے تھوڑی مقدار میں آزمائیں۔',
    safety: 'سیلیک سیفٹی: چاول، جوار، اسٹارچ اور بیسن قدرتی طور پر گلوٹن فری ہیں، لیکن پیسنے یا پیکنگ کے دوران آلودگی ہو سکتی ہے۔ تصدیق شدہ گلوٹن فری پیک استعمال کریں اور مشترکہ چکی یا کھلے ڈبوں سے بچیں۔',
    options: {
      roti: ['روٹی / پراٹھا', 'لچکدار آٹے کے لیے بائنڈر شامل ہے۔'],
      baking: ['کیک / کوکیز', 'ہلکا اسٹارچ پر مبنی بیکنگ مکس۔'],
      coating: ['کرنچی کوٹنگ', 'پکوڑوں، کٹلٹس اور تلی ہوئی چیزوں کے لیے۔'],
      sooji: ['سوجی جیسی ڈش', 'موٹے چاول کے راوے کا متبادل۔']
    },
    ingredients: {
      rice: 'باریک چاول کا آٹا',
      jowar: 'جوار کا آٹا',
      tapioca: 'ٹیپیوکا اسٹارچ',
      potato: 'آلو کا اسٹارچ',
      psyllium: 'اسپغول کے چھلکے کا باریک پاؤڈر',
      corn: 'کارن اسٹارچ (مکئی کا آٹا نہیں)',
      besan: 'بیسن',
      riceRava: 'موٹا پسا ہوا چاول (رائس راوَہ)'
    },
    notes: {
      roti: 'اسپغول آٹے کو باندھنے میں مدد دیتا ہے اور پانی جذب کرتا ہے۔ پانی آہستہ آہستہ شامل کریں اور بیلنے سے پہلے آٹے کو کچھ دیر رکھیں۔',
      baking: 'باریک پسا ہوا چاول کا آٹا استعمال کریں۔ یہ سادہ کیک اور کوکیز کے لیے ابتدائی مکس ہے؛ خمیر والی روٹی یا تہہ دار پیسٹری کی ضمانت نہیں۔',
      coating: 'پکوڑوں، کٹلٹس اور تلی ہوئی چیزوں کے لیے کرنچی کوٹنگ۔ نمک اور مصالحے الگ شامل کریں۔',
      sooji: 'باریک چاول کے آٹے کے بجائے موٹا چاول کا راوَہ استعمال کریں۔ ساخت ملتی جلتی ہے مگر پانی اور پکنے کا وقت مختلف ہو سکتا ہے؛ پہلے تھوڑی مقدار آزمائیں۔'
    }
  }
};

const PRESETS = {
  roti: {
    icon: '🫓',
    title: 'roti',
    note: 'roti',
    parts: [
      { id: 'rice', percent: 40 },
      { id: 'jowar', percent: 25 },
      { id: 'tapioca', percent: 20 },
      { id: 'potato', percent: 10 },
      { id: 'psyllium', percent: 5 }
    ]
  },
  baking: {
    icon: '🍰',
    title: 'baking',
    note: 'baking',
    parts: [
      { id: 'rice', percent: 40 },
      { id: 'tapioca', percent: 25 },
      { id: 'potato', percent: 20 },
      { id: 'corn', percent: 15 }
    ]
  },
  coating: {
    icon: '🍟',
    title: 'coating',
    note: 'coating',
    parts: [
      { id: 'rice', percent: 50 },
      { id: 'corn', percent: 30 },
      { id: 'besan', percent: 20 }
    ]
  },
  sooji: {
    icon: '🥣',
    title: 'sooji',
    note: 'sooji',
    parts: [
      { id: 'riceRava', percent: 100 }
    ]
  }
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, function (char) {
    return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char];
  });
}

export function calculateBlend(use, amount) {
  const preset = PRESETS[use];
  const numeric = Number(amount);
  if (!preset) throw new RangeError('Unknown blend type.');
  if (!Number.isFinite(numeric) || numeric < 100 || numeric > 5000) {
    throw new RangeError('Blend quantity must be between 100 and 5,000 grams.');
  }
  const total = Math.round(numeric);
  let assigned = 0;
  const ingredients = preset.parts.map(function (part, index) {
    const grams = index === preset.parts.length - 1
      ? total - assigned
      : Math.round(total * part.percent / 100);
    assigned += grams;
    return { id: part.id, percent: part.percent, grams: grams };
  });
  if (ingredients.some(function (part) { return part.grams < 0; })) {
    throw new RangeError('Blend quantity is too small for whole-gram rounding.');
  }
  return { use: use, total: total, ingredients: ingredients };
}

export function renderSubstitutionCalculator(lang, use, amount, result, hasError) {
  const t = TEXT[lang === 'ur' ? 'ur' : 'en'];
  const selected = PRESETS[use] ? use : 'roti';
  const safeAmount = Math.min(5000, Math.max(100, Math.round(Number(amount) || 250)));
  const choices = Object.keys(PRESETS).map(function (key) {
    const preset = PRESETS[key];
    const option = t.options[key];
    return '<button type="button" class="subcalc-choice" data-subcalc-use="' + key + '" aria-pressed="' + (selected === key) + '">' +
      '<span class="subcalc-icon" aria-hidden="true">' + preset.icon + '</span>' +
      '<span class="subcalc-choice-copy"><strong>' + escapeHtml(option[0]) + '</strong><small>' + escapeHtml(option[1]) + '</small></span>' +
      '<span class="subcalc-check" aria-hidden="true">' + (selected === key ? '✓' : '') + '</span>' +
      '</button>';
  }).join('');

  let resultHtml = '<div class="subcalc-empty" aria-live="polite">' + escapeHtml(hasError ? t.invalid : t.empty) + '</div>';
  if (result && PRESETS[result.use]) {
    const rows = result.ingredients.map(function (part) {
      const name = t.ingredients[part.id] || part.id;
      return '<div class="subcalc-result-row">' +
        '<div class="subcalc-result-label"><strong>' + escapeHtml(name) + '</strong><span>' + part.percent + '%</span></div>' +
        '<div class="subcalc-meter" aria-hidden="true"><span style="width:' + part.percent + '%"></span></div>' +
        '<strong class="subcalc-grams">' + part.grams + ' ' + escapeHtml(t.grams) + '</strong>' +
        '</div>';
    }).join('');
    resultHtml = '<div class="subcalc-result" aria-live="polite">' +
      '<div class="subcalc-result-head"><strong>' + escapeHtml(t.result) + '</strong><span>' + escapeHtml(t.total) + ': ' + result.total + ' ' + escapeHtml(t.grams) + '</span></div>' +
      rows +
      '<p class="subcalc-method">' + escapeHtml(t.notes[result.use]) + '</p>' +
      '<p class="subcalc-method muted">' + escapeHtml(t.rounded) + '</p>' +
      '</div>';
  }

  return '<section class="subcalc" aria-labelledby="subcalc-title">' +
    '<div class="subcalc-kicker"><span>' + escapeHtml(t.eyebrow) + '</span><span class="subcalc-kicker-mark">GF / PK</span></div>' +
    '<h3 id="subcalc-title">' + escapeHtml(t.title) + '</h3>' +
    '<p class="subcalc-intro">' + escapeHtml(t.intro) + '</p>' +
    '<div class="subcalc-field-label">' + escapeHtml(t.choose) + '</div>' +
    '<div class="subcalc-options" role="group" aria-label="' + escapeHtml(t.choose) + '">' + choices + '</div>' +
    '<label class="subcalc-amount-label" for="subcalcAmount">' + escapeHtml(t.amount) + '</label>' +
    '<div class="subcalc-amount-wrap"><input id="subcalcAmount" type="number" min="100" max="5000" step="1" inputmode="numeric" value="' + safeAmount + '"><span>' + escapeHtml(t.grams) + '</span></div>' +
    '<p class="subcalc-help">' + escapeHtml(t.amountHelp) + '</p>' +
    '<button type="button" class="btn subcalc-run" data-subcalc-run>' + escapeHtml(t.calculate) + ' <span aria-hidden="true">→</span></button>' +
    resultHtml +
    '<div class="subcalc-cautions"><p><strong>!</strong> ' + escapeHtml(t.warning) + '</p><p><strong>✓</strong> ' + escapeHtml(t.safety) + '</p></div>' +
    '</section>';
}
