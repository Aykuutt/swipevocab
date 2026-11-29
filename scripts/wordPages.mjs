// Uygulamanın kelime listelerinden herkese açık, okunabilir kelime sayfaları üretir (/kelimeler/...).
// Derleme sırasında vite.config.js çağırır. Bu sayfalar arama motorları ve AdSense için uygulamanın
// içeriğini giriş yapmadan da görünür kılar; reklam yalnızca bu içerikli sayfalarda gösterilir.
import { LANGUAGES, LANGUAGE_ORDER, displayWord } from "../src/data/languages.js";
import { TOPICS } from "../src/data/topics.js";
import { WORDS as en } from "../src/data/langs/en.js";
import { WORDS as de } from "../src/data/langs/de.js";
import { WORDS as es } from "../src/data/langs/es.js";
import { WORDS as fr } from "../src/data/langs/fr.js";

const PACKS = { en, de, es, fr };
const LEVELS = ["A1", "A2", "B1", "B2", "C1"];
const SITE = "https://kelimanya.com.tr";
const SLUG = { en: "ingilizce", de: "almanca", es: "ispanyolca", fr: "fransizca" };
const LEVEL_NOTE = {
  A1: "başlangıç seviyesi: günlük hayatta en çok karşılaşacağın temel kelimeler",
  A2: "temel seviye: kendini basit cümlelerle ifade etmeni sağlayan kelimeler",
  B1: "orta seviye: iş, seyahat ve sohbetlerde rahat konuşmanı sağlayan kelimeler",
  B2: "orta üstü seviye: haberleri, makaleleri ve iş yazışmalarını anlamanı sağlayan kelimeler",
  C1: "ileri seviye: akademik ve profesyonel metinlerde geçen kelimeler",
};
const POS = { noun: "isim", verb: "fiil", adjective: "sıfat", adverb: "zarf", phrase: "kalıp", preposition: "edat", pronoun: "zamir", conjunction: "bağlaç", interjection: "ünlem", determiner: "belirleyici" };

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const STYLE = `
  .words { width: 100%; border-collapse: collapse; margin: 12px 0 20px; font-size: 15px; }
  .words th, .words td { text-align: left; vertical-align: top; padding: 8px 6px; border-bottom: 1px solid var(--line); }
  .words th { color: var(--dim); font-weight: 600; font-size: 13px; }
  .words .w { font-weight: 700; white-space: nowrap; }
  .words .ph, .words .pos { color: var(--dim); font-size: 13px; font-weight: 400; display: block; }
  .words .ex { font-style: italic; color: var(--dim); display: block; margin-top: 2px; }
  .nav { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0 16px; }
  .nav a, .nav span { padding: 4px 10px; border: 1px solid var(--line); border-radius: 999px; text-decoration: none; font-size: 14px; }
  .nav span { background: var(--accent); color: var(--card); border-color: var(--accent); }
  .cta { display: inline-block; margin: 8px 0; padding: 10px 18px; border-radius: 12px; background: var(--accent); color: var(--card); text-decoration: none; font-weight: 700; }
  .ad { margin: 20px 0; min-height: 100px; }
  @media (max-width: 560px) { .words .w { white-space: normal; } }
`;

function adBlock(client, slot) {
  if (!client || !slot) return "";
  return `<div class="ad"><ins class="adsbygoogle" style="display:block" data-ad-client="${client}" data-ad-slot="${slot}" data-ad-format="auto" data-full-width-responsive="true"></ins><script>(adsbygoogle = window.adsbygoogle || []).push({});</script></div>`;
}

function page({ title, description, path, body, ads }) {
  const script = ads.client
    ? `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ads.client}" crossorigin="anonymous"></script>`
    : "";
  return `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <link rel="canonical" href="${SITE}${path}" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <link rel="stylesheet" href="/legal.css" />
  <style>${STYLE}</style>
  ${script}
</head>
<body>
  <main class="legal">
    <a class="back" href="/kelimeler/">← Tüm kelime listeleri</a>
${body}
    <p style="margin-top:28px;font-size:14px">
      <a href="/">Kelimanya'yı aç</a> · <a href="/hakkinda.html">Hakkında</a> · <a href="/iletisim.html">İletişim</a> · <a href="/gizlilik.html">Gizlilik</a>
    </p>
  </main>
</body>
</html>
`;
}

function levelPage(lang, level, words, ads) {
  const L = LANGUAGES[lang];
  const path = `/kelimeler/${SLUG[lang]}-${level.toLowerCase()}.html`;
  const nav = LEVELS.filter((lv) => PACKS[lang].some((w) => w.level === lv))
    .map((lv) => (lv === level ? `<span>${lv}</span>` : `<a href="/kelimeler/${SLUG[lang]}-${lv.toLowerCase()}.html">${lv}</a>`))
    .join("");
  const byTopic = Object.keys(TOPICS)
    .map((t) => [t, words.filter((w) => w.topic === t)])
    .filter(([, list]) => list.length);
  let rowCount = 0;
  let adPlaced = false;
  const sections = byTopic
    .map(([t, list]) => {
      const rows = list
        .map(
          (w) => `<tr><td class="w">${esc(displayWord(w))}<span class="ph">${esc(w.phonetic)}</span><span class="pos">${esc(POS[w.pos] || w.pos)}</span></td><td><strong>${esc(w.tr)}</strong><br>${esc(w.definition)}<span class="ex">${esc(w.example)}</span></td></tr>`,
        )
        .join("\n");
      rowCount += list.length;
      let html = `<h2>${esc(TOPICS[t].label)} (${list.length} kelime)</h2>
<table class="words"><thead><tr><th>${esc(L.name)}</th><th>Türkçe anlamı, tanımı ve örnek cümle</th></tr></thead><tbody>
${rows}
</tbody></table>`;
      if (!adPlaced && rowCount >= 12) {
        html += adBlock(ads.client, ads.slot);
        adPlaced = true;
      }
      return html;
    })
    .join("\n");
  const body = `
    <h1>${esc(L.name)} ${level} kelimeleri</h1>
    <p class="updated">${words.length} kelime · Türkçe anlamları, okunuşları ve örnek cümleleriyle</p>
    <nav class="nav" aria-label="Seviyeler">${nav}</nav>
    <p>
      Bu sayfada ${esc(L.name.toLowerCase())} ${level} kelimeleri var. ${level}, ${LEVEL_NOTE[level]}.
      Her kelimenin yanında okunuşu, türü, Türkçe anlamı, kısa bir tanımı ve kelimenin geçtiği örnek bir cümle bulunur.
      Kelimeler konulara göre gruplandı. Listeyi okumak iyi bir başlangıçtır, ama kelimeyi kalıcı öğrenmek için
      aralıklı tekrar gerekir: Kelimanya'da bu kelimeleri kart kaydırarak, dinleyip yazarak ve cümle kurarak çalışabilirsin.
    </p>
    <a class="cta" href="/">Bu kelimeleri Kelimanya'da çalış</a>
${sections}
${adPlaced ? "" : adBlock(ads.client, ads.slot)}
    <h2>Bu kelimeleri nasıl ezberlersin?</h2>
    <ul>
      <li><strong>Az ama her gün:</strong> günde 10–15 kelime, haftada bir gün 100 kelimeden daha kalıcıdır.</li>
      <li><strong>Cümle içinde öğren:</strong> örnek cümleyi yüksek sesle oku; kelime tek başına değil, kalıbıyla aklında kalır.</li>
      <li><strong>Unutmadan önce tekrar et:</strong> yeni kelimeyi ertesi gün, sonra 3 gün, sonra 1 hafta sonra tekrar gör.</li>
      <li><strong>Kendini sına:</strong> Türkçesine bakıp kelimeyi hatırlamaya çalış; tanımak ile hatırlamak farklı şeylerdir.</li>
    </ul>`;
  return {
    path,
    html: page({
      title: `${L.name} ${level} Kelimeleri: Türkçe Anlamları ve Örnek Cümleler | Kelimanya`,
      description: `${words.length} ${L.name.toLowerCase()} ${level} kelimesi: okunuşları, Türkçe anlamları, tanımları ve örnek cümleleriyle, konulara göre.`,
      path,
      body,
      ads,
    }),
  };
}

function indexPage(lists) {
  const blocks = LANGUAGE_ORDER.map((lang) => {
    const items = lists
      .filter((l) => l.lang === lang)
      .map((l) => `<li><a href="${l.path}">${esc(LANGUAGES[lang].name)} ${l.level} kelimeleri</a> (${l.count} kelime)</li>`)
      .join("\n");
    return `<h2>${esc(LANGUAGES[lang].name)}</h2><ul>${items}</ul>`;
  }).join("\n");
  const total = lists.reduce((s, l) => s + l.count, 0);
  const body = `
    <h1>Kelime listeleri</h1>
    <p class="updated">${total} kelime · 4 dil · A1'den C1'e</p>
    <p>
      Kelimanya'da çalışılan bütün kelimeler burada, dile ve seviyeye göre listelendi. Her listede kelimenin okunuşu,
      Türkçe anlamı, kısa bir tanımı ve örnek bir cümle var. Hangi seviyeden başlayacağını bilmiyorsan A1 ile başla;
      listedeki kelimelerin çoğunu biliyorsan bir üst seviyeye geç.
    </p>
    <a class="cta" href="/">Kelimanya'da öğrenmeye başla</a>
${blocks}`;
  return page({
    title: "İngilizce, Almanca, İspanyolca ve Fransızca Kelime Listeleri | Kelimanya",
    description: `${total} kelime: İngilizce, Almanca, İspanyolca ve Fransızca A1–C1 kelime listeleri, Türkçe anlamları ve örnek cümleleriyle.`,
    path: "/kelimeler/",
    body,
    ads: { client: "", slot: "" },
  });
}

/** { "kelimeler/....html": html } ve site haritası adresleri döndürür. */
export function buildWordPages(ads = {}) {
  const files = {};
  const lists = [];
  for (const lang of LANGUAGE_ORDER) {
    for (const level of LEVELS) {
      const words = PACKS[lang].filter((w) => w.level === level);
      if (!words.length) continue;
      const p = levelPage(lang, level, words, ads);
      files[p.path.slice(1)] = p.html;
      lists.push({ lang, level, path: p.path, count: words.length });
    }
  }
  files["kelimeler/index.html"] = indexPage(lists);
  const urls = ["/kelimeler/", ...lists.map((l) => l.path)];
  return { files, urls };
}
