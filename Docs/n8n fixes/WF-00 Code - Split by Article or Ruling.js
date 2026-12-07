const file = $('Postgres: Start File').first().json;
const allPages = $input.all().flatMap(i => i.json.pages || []).sort((a, b) => a.page_number - b.page_number);

// \u0000 = glyph مش مقروء من الـ PDF، وPostgres بيرفضه في text
const clean = (t = '') => t.replace(/\u0000/g, '');

// بعض ملفات الجريدة الرسمية بتطلع الأرقام هندي (١٢٣) — نحولها 123 عشان الـ regex و أرقام المواد
const asciiDigits = (t = '') => t
  .replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660))
  .replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x06F0));

// بعض ملفات PDF بتطلع فيها لام-ألف و"ال" و"لى" مقلوبة لما يتسحب منها النص
const WORD_FIX = [
  ['خالل', 'خلال'], ['هؤالء', 'هؤلاء'], ['سالح', 'سلاح'], ['عالني', 'علاني'], ['اختالس', 'اختلاس'],
  ['إفالس', 'إفلاس'], ['مداوالت', 'مداولات'], ['عالمات', 'علامات'], ['مالحظ', 'ملاحظ'], ['إعالن', 'إعلان'],
  ['ميالد', 'ميلاد'], ['ثالثمائة', 'ثلاثمائة'], ['ثالثين', 'ثلاثين'], ['آلحاد', 'لآحاد']
];
const WHOLE_FIX = { 'أوال': 'أولا', 'اوال': 'اولا', 'بدال': 'بدلا', 'ليال': 'ليلا', 'طفال': 'طفلا', 'حامال': 'حاملا', 'غالل': 'غلال' };
const fixText = (t = '') => {
  let s = t
    .replace(/باالله/g, 'بالله')
    // "املادة" → "المادة"، "اجلنائية" → "الجنائية"
    .replace(/(^|[\s)(«"'\-–])ا([مجخح])ل(?=[\u0621-\u065F\u0670\u0640])/g, '$1ال$2')
    // "االصرار" "اإلخالل" "األحوال" "اآلتية" (وبعد و/ف/ب/ك) → "الاصرار" "الإخلال" "الأحوال" "الآتية"
    .replace(/(^|[^\u0621-\u065F\u0670\u0640])([وفبك]?)ا([اأإآ])ل/g, '$1$2ال$3')
    // "لالستعمال" → "للاستعمال"
    .replace(/(^|[^\u0621-\u065F\u0670\u0640])([وف]?)ل([اأإآ])ل/g, '$1$2لل$3')
    // "عىل" "إىل" → "على" "إلى"
    .replace(/ىل(?![\u0621-\u065F\u0670\u0640])/g, 'لى')
    // "ال" / "وال" / "إال" كلمة لوحدها → "لا" / "ولا" / "إلا"
    .replace(/(^|[^\u0621-\u065F\u0670\u0640])([وفإأ]?)ال(?![\u0621-\u065F\u0670\u0640\u200B-\u200F\uE000-\uF8FF]|\s*[\u064B-\u0652])/g, '$1$2لا');
  for (const [a, b] of WORD_FIX) s = s.split(a).join(b);
  return s.replace(/[\u0621-\u065F\u0670\u0640]+/g, w => WHOLE_FIX[w] || w);
};

const chunks = [];

if (file.source_type === 'legislation') {
  const combined = allPages
    .map(p => `\n<<<PAGE:${p.page_number}>>>\n${fixText(asciiDigits(p.text || ''))}`)
    .join('\n');

  // A: عنوان المادة في سطر لوحده، بأي شكل من دول:
  //   "مادة 230"  "المادة 243 مكرر"  ")أ( المادة 306 مكرر"  "مادة)١(" (أقواس معكوسة من غير مسافة)  "مادة (12 مكرراً)"
  const reA = /(?:^|\n)[ \t]*(?:[)(]?([^()\n]{1,8})[)(][ \t]*)?(?:ال)?مادة[ \t]*[)(]?[ \t]*(\d{1,4})[ \t]*(?:(مكرر)[اً]{0,2})?[ \t]*(?:[)(][ \t]*([\u0621-\u064A])[ \t]*[)(])?[ \t]*[)(]?[ \t\u064B]*(?=\n|$)/g;
  // B (PDF مكسور): رقم في سطر لوحده + سطر \u0000 + بقايا كلمة "مادة"
  const reB = /(?:^|\n)[ \t]*(\d{1,4})[ \t]*\n[ \t]*\u0000[^\n]*\n[^\n]*(?=\n)/g;

  let hdrs = [...combined.matchAll(reA)].map(m => ({
    index: m.index, end: m.index + m[0].length, num: m[2], mk: m[3], sub: m[1] || m[4]
  }));
  if (!hdrs.length) hdrs = [...combined.matchAll(reB)].map(m => ({ index: m.index, end: m.index + m[0].length, num: m[1] }));
  hdrs = hdrs.filter(h => Number(h.num) < 1800); // يستبعد السنين زي 1937

  const seen = {};
  for (let i = 0; i < hdrs.length; i++) {
    const h = hdrs[i];
    const end = i + 1 < hdrs.length ? hdrs[i + 1].index : combined.length;

    const pageHits = [...combined.slice(0, h.end).matchAll(/<<<PAGE:(\d+)>>>/g)];
    const sourcePage = pageHits.length ? Number(pageHits[pageHits.length - 1][1]) : (allPages[0]?.page_number || 1);

    const art = h.num + (h.mk ? ' مكرر' : '') + (h.sub ? ` (${h.sub.trim()})` : '');
    // رقم مادة متكرر في الملف (غلطة مطبعية) → key مختلف عشان مايكتبش فوق التاني
    seen[art] = (seen[art] || 0) + 1;
    const keyPart = seen[art] > 1 ? `${art}#${seen[art]}` : art;

    const content = clean(
      combined.slice(h.end, end)
        // رأس كل صفحة في الجريدة الرسمية: "الجريدة الرسمية – العدد ... " + رقم الصفحة في السطر اللي بعده
        .replace(/<<<PAGE:\d+>>>[ \t]*\n[ \t]*الجريدة الرسمية[^\n]*(?:\n[ \t]*\d{1,4}[ \t]*)?(?=\n|$)/g, '')
        .replace(/<<<PAGE:\d+>>>/g, '')
        .replace(/\n\s*\d+\s*\/\s*\d+\s*(?=\n|$)/g, '') // أرقام الصفحات "25 / 3"
    ).trim();
    if (content.length < 15) continue;

    chunks.push({ json: {
      file_id: file.id,
      chunk_key: `${file.jurisdiction}-${file.law_number || 'LAW'}-${file.law_year || '0'}:art:${keyPart}`,
      source_type: file.source_type,
      title: fixText(file.title || ''),
      article_number: art,
      ruling_number: null,
      heading: `المادة ${art}`,
      content,
      source_page: sourcePage
    }});
  }
} else {
  // أحكام / فقه: chunk لكل صفحة على حدود الفقرات (<= 2800 حرف)
  for (const p of allPages) {
    const paras = clean(fixText(asciiDigits(p.text))).split(/\n{2,}/).map(s => s.trim()).filter(Boolean);
    let buf = '', ord = 0;
    const push = () => chunks.push({ json: {
      file_id: file.id, chunk_key: `${file.id}:p${p.page_number}:${ord++}`,
      source_type: file.source_type, title: fixText(file.title || ''),
      article_number: null, ruling_number: null, heading: null,
      content: buf, source_page: p.page_number
    }});
    for (const para of paras) {
      if (buf && (buf + '\n\n' + para).length > 2800) { push(); buf = para; }
      else buf = buf ? `${buf}\n\n${para}` : para;
    }
    if (buf) push();
  }
}

return chunks.length ? chunks : [{ json: { no_chunks: true } }];
