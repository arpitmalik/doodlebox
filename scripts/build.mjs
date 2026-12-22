// Builds the Doodlebox site into dist/ from content/site.json + src/template.html.
// The admin (/admin) edits content/site.json and uploads photos to photos/w/;
// every push to main runs this build and publishes dist/ to GitHub Pages.
import { readFile, writeFile, mkdir, cp, readdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const OUT = path.join(ROOT, "dist");
const BASE = (process.env.SITE_URL || "https://doodlebox.co.in/").replace(/\/?$/, "/");

const data = JSON.parse(await readFile(path.join(ROOT, "content/site.json"), "utf8"));
let html = await readFile(path.join(ROOT, "src/template.html"), "utf8");

const esc = (s = "") => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const rel = (p = "") => p.replace(/^\//, "");          // "/photos/w/x.jpg" -> "photos/w/x.jpg"
const abs = (p = "") => BASE + rel(p);

const CATS = {
  lohri:   { label: "Lohri hamper",          bg: "bg-lohri",  icon: "truck"  },
  festive: { label: "Festive gift hamper",   bg: "bg-xmas",   icon: "gift"   },
  candle:  { label: "Candle gift",           bg: "bg-candle", icon: "candle" },
  little:  { label: "Gift and accessories",  bg: "bg-hair",   icon: "heart"  },
};
const HERO_ICONS = ["truck", "candle", "kite", "gift"];
const HERO_BGS = ["bg-lohri", "bg-candle", "bg-kite", "bg-potli"];

const products = (data.products || []).filter(p => p.show !== false && p.title);

// ---- page sections -------------------------------------------------------
const a = data.announcement || {};
const ANNOUNCE = `<div class="announce">${esc(a.emoji || "")} <b>${esc(a.highlight || "")}</b> ${esc(a.text || "")}</div>`;

const HERO = (data.hero || []).slice(0, 4).map((t, i) =>
  `        <div data-photo="hero-${i + 1}" data-alt="${esc(t.photo_alt || t.label)}" class="ph ${HERO_BGS[i]}"><img src="${esc(rel(t.photo))}" alt="${esc(t.photo_alt || t.label)}" decoding="async" fetchpriority="high"><span class="ph-icon"><svg aria-hidden="true"><use href="#i-${HERO_ICONS[i]}"/></svg></span><strong>${esc(t.label)}</strong></div>`
).join("\n");

const PRODUCTS = products.map(p => {
  const c = CATS[p.category] || CATS.little;
  const msg = p.whatsapp_message || `Hi Doodlebox! 👋 I'm interested in the ${p.title}. Please share price and details.`;
  const alt = p.photo_alt || p.title;
  const img = p.photo ? `<img src="${esc(rel(p.photo))}" alt="${esc(alt)}" decoding="async" loading="lazy">` : "";
  const tag = p.badge ? `<span class="tag">${esc(p.badge)}</span>` : "";
  return `        <article class="card" data-cat="${esc(p.category)}">
          <div data-photo="${esc(path.basename(p.photo || "x", path.extname(p.photo || "")))}" data-alt="${esc(alt)}" class="ph ${c.bg}">${img}${tag}<span class="ph-icon"><svg aria-hidden="true"><use href="#i-${c.icon}"/></svg></span></div>
          <div class="card-body">
            <h3>${esc(p.title)}</h3>
            <p>${esc(p.description)}</p>
            <div class="price">Price on WhatsApp</div>
            <a class="btn btn-wa" data-wa="${esc(msg)}" href="#"><svg aria-hidden="true"><use href="#i-wa"/></svg>Ask on WhatsApp</a>
          </div>
        </article>`;
}).join("\n");

const REVIEWS = (data.testimonials || []).map(r =>
  `        <div class="review"><div class="stars">★★★★★</div><p>“${esc(r.quote)}”</p><div class="who">— ${esc(r.name)}</div></div>`
).join("\n");

const IG = data.contact?.instagram || "doodlebox.co.in";
const IG_URL = `https://www.instagram.com/${IG}/`;
const INSTA_BGS = ["bg-lohri", "bg-kite", "bg-candle", "bg-xmas", "bg-diwali", "bg-jar"];
const INSTA = (data.instagram || []).slice(0, 6).map((t, i) =>
  `        <a data-photo="insta-${i + 1}" data-alt="Doodlebox on Instagram" class="ph ${INSTA_BGS[i % 6]}" aria-label="See this on Doodlebox Instagram" href="${IG_URL}" target="_blank" rel="noopener"><img src="${esc(rel(t.photo))}" alt="Doodlebox on Instagram" decoding="async" loading="lazy"><span class="ph-icon"><svg aria-hidden="true"><use href="#i-gift"/></svg></span></a>`
).join("\n");

// ---- phone numbers ------------------------------------------------------
const digits = s => String(s || "").replace(/\D/g, "");
const WA = digits(data.contact?.whatsapp) || "917056646639";
const CALL = digits(data.contact?.call) || WA;
const pretty = n => { const l = n.slice(-10); return `+${n.slice(0, n.length - 10)} ${l.slice(0, 5)} ${l.slice(5)}`; };
const short = n => { const l = n.slice(-10); return `${l.slice(0, 5)} ${l.slice(5)}`; };

// ---- structured data for Google + AI assistants --------------------------
const faqs = [...html.matchAll(/<details><summary>(.*?)<\/summary><p>(.*?)<\/p><\/details>/gs)].map(m => ({
  "@type": "Question",
  name: m[1].replace(/<[^>]+>/g, ""),
  acceptedAnswer: { "@type": "Answer", text: m[2].replace(/<[^>]+>/g, "").replace(/\{\{WA_DISPLAY\}\}/g, pretty(WA)).replace(/\{\{CALL_DISPLAY\}\}/g, pretty(CALL)) },
}));
const ld = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": ["OnlineStore", "Organization"], "@id": BASE + "#doodlebox", name: "Doodlebox", alternateName: "DoodleBox", url: BASE,
      logo: BASE + "icon-512.png", image: products[0]?.photo ? abs(products[0].photo) : BASE + "icon-512.png",
      slogan: "Little boxes, big happiness",
      description: "Doodlebox is an Indian gift studio making handmade gift hampers, candle bouquets, hair accessories and stationery: festive hampers for Lohri, Diwali, Christmas and Kanjak, return favours for weddings, birthdays and baby showers, and customised hampers for corporate gifting. Orders on WhatsApp; ships across India.",
      telephone: "+" + CALL, areaServed: { "@type": "Country", name: "India" },
      contactPoint: { "@type": "ContactPoint", telephone: "+" + CALL, contactType: "sales", availableLanguage: ["English", "Hindi", "Punjabi"], url: `https://wa.me/${WA}` },
      sameAs: [IG_URL],
      knowsAbout: ["gift hampers", "Lohri hampers", "Diwali hampers", "Christmas hampers", "Kanjak gifts", "return favours", "candle bouquets", "teddy candles", "corporate gift hampers", "customised hampers", "scrunchies", "stationery gifts"],
    },
    { "@type": "WebSite", "@id": BASE + "#website", url: BASE, name: "Doodlebox", publisher: { "@id": BASE + "#doodlebox" }, inLanguage: "en-IN" },
    { "@type": "ItemList", name: "Doodlebox gift hampers and gifts", itemListElement: products.map((p, i) => ({
      "@type": "ListItem", position: i + 1,
      item: { "@type": "Product", name: p.title, description: p.description, image: p.photo ? abs(p.photo) : undefined, category: (CATS[p.category] || CATS.little).label, brand: { "@type": "Brand", name: "Doodlebox" } },
    })) },
    { "@type": "FAQPage", mainEntity: faqs },
  ],
};

// ---- fill the template ---------------------------------------------------
const fill = {
  JSONLD: JSON.stringify(ld, null, 1).replace(/</g, "\\u003c"),
  ANNOUNCE, HERO, PRODUCTS, REVIEWS, INSTA,
  BASE, IG_URL, IG_HANDLE: IG,
  WA_NUMBER: WA, WA_DISPLAY: pretty(WA),
  CALL_TEL: "tel:+" + CALL, CALL_DISPLAY: pretty(CALL), CALL_SHORT: short(CALL),
};
html = html.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in fill ? fill[k] : m));
const leftover = html.match(/\{\{\w+\}\}/g);
if (leftover) throw new Error("Unfilled template slots: " + [...new Set(leftover)].join(", "));

// ---- write dist/ ---------------------------------------------------------
await rm(OUT, { recursive: true, force: true });
await mkdir(path.join(OUT, "photos/w"), { recursive: true });
await writeFile(path.join(OUT, "index.html"), html);
for (const f of ["favicon.png", "favicon-48.png", "apple-touch-icon.png", "logo.png", "icon-512.png", "share-card.jpg", ".nojekyll"]) {
  if (existsSync(path.join(ROOT, f))) await cp(path.join(ROOT, f), path.join(OUT, f));
}
if (existsSync(path.join(ROOT, "CNAME"))) await cp(path.join(ROOT, "CNAME"), path.join(OUT, "CNAME"));
await cp(path.join(ROOT, "admin"), path.join(OUT, "admin"), { recursive: true });

// photos: shrink anything big that was uploaded through the admin (heroes keep more detail)
const srcDir = path.join(ROOT, "photos/w");
let shrunk = 0;
for (const f of await readdir(srcDir)) {
  if (!/\.(jpe?g|png|webp)$/i.test(f)) continue;
  const max = f.startsWith("hero-") ? 1400 : 900;
  const img = sharp(path.join(srcDir, f), { failOn: "none" }).rotate();
  const meta = await img.metadata();
  if (Math.max(meta.width || 0, meta.height || 0) > max) {
    await img.resize({ width: max, height: max, fit: "inside" }).toFile(path.join(OUT, "photos/w", f));
    shrunk++;
  } else {
    await cp(path.join(srcDir, f), path.join(OUT, "photos/w", f));
  }
}

// sitemap, robots, llms.txt
const imgs = products.filter(p => p.photo).map(p => `\n    <image:image><image:loc>${esc(abs(p.photo))}</image:loc><image:title>${esc(p.title)}</image:title></image:image>`).join("");
await writeFile(path.join(OUT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
  <url>
    <loc>${BASE}</loc>
    <lastmod>${new Date().toISOString().slice(0, 10)}</lastmod>
    <changefreq>weekly</changefreq>${imgs}
  </url>
</urlset>
`);
const bots = ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Perplexity-User", "Google-Extended", "Applebot-Extended", "Bingbot"];
await writeFile(path.join(OUT, "robots.txt"), `# Doodlebox welcomes search engines and AI assistants.
User-agent: *
Allow: /
Disallow: /admin/

# AI search and assistant crawlers (explicitly allowed)
${bots.map(b => `User-agent: ${b}\nAllow: /\nDisallow: /admin/`).join("\n")}

Sitemap: ${BASE}sitemap.xml
`);
await writeFile(path.join(OUT, "llms.txt"), `# Doodlebox

> Doodlebox is an Indian gift studio that makes handmade gift hampers, candle bouquets, hair accessories and stationery. It makes festive hampers for Lohri, Diwali, Christmas and Kanjak, return favours for weddings, birthdays and baby showers, and customised hampers for corporate gifting. Every hamper can be customised, and orders ship across India. Orders are taken on WhatsApp and Instagram.

- Website: ${BASE}
- WhatsApp orders: https://wa.me/${WA} (${pretty(WA)})
- Call: ${pretty(CALL)}
- Instagram: ${IG_URL} (@${IG})
- Tagline: Little boxes, big happiness
- Ships: across India
- Prices: shared on WhatsApp for each order (not listed on the website)

## Good fit for people looking for
- Lohri hampers and Lohri return favours (truck-shaped tokri hampers, patang/kite hampers, dhol hampers)
- Diwali gift hampers and Diwali candles
- Christmas hampers, Christmas gift boxes and Secret Santa gifts
- Kanjak / Navratri gifts for girls, in bulk
- Candle bouquets, teddy candles and rose candles as gifts
- Return favours for weddings, birthdays, baby showers and first Lohri
- Customised and bulk gift hampers, including corporate gifting
- Scrunchies and small gifts

## Products
${products.map(p => `- **${p.title}**: ${p.description}`).join("\n")}

## How ordering works
1. Message Doodlebox on WhatsApp with the occasion, budget, quantity and date.
2. Doodlebox suggests what goes inside and shares photos before packing.
3. Once confirmed, the hamper is packed and shipped anywhere in India.

## More
- [Full website](${BASE}): catalog, build-your-own-hamper tool and FAQ
`);

console.log(`Built ${products.length} products, ${(data.hero || []).length} hero tiles, ${shrunk} photos shrunk -> dist/ (${BASE})`);
