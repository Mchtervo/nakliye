/**
 * Peri'nin sosyal hafızası: iyi paylaşım yapan X / Threads hesapları ve işe yarayan etiketler.
 * Her tur bulduğu paylaşımların yazarlarını ve etiketlerini buraya ekler; sonraki turlar önce bu
 * hesapların sayfalarına bakar ve bu etiketlerle arar. Patronun 👍/🚀 oyları hesabı yükseltir, 👎 düşürür.
 */
import { promises as fs } from "fs";
import path from "path";
import { ILHAM_DIR, ilhamFikirleri } from "@/lib/ilham";

export type SosyalHesap = { platform: "x" | "threads"; ad: string; puan: number; neden?: string; son?: string; /** Patron oylarından şimdiye kadar eklenen puan */ oyPuan?: number };
export type SosyalHafiza = { hesaplar: SosyalHesap[]; etiketler: { metin: string; puan: number }[]; /** Puanı verilmiş fikirler (tekrar sayılmasın) */ islenenFikir?: string[] };

const DOSYA = () => path.join(ILHAM_DIR, "sosyal-hafiza.json");

/** Başlangıç: patronun gösterdiği örnekler + temel hesaplar. */
const TOHUM: SosyalHafiza = {
  hesaplar: [
    { platform: "threads", ad: "motions.flow", puan: 3, neden: "SaaS ürün demo videosu: tasarım, UI animasyonu, geçiş, son hareket — 4 görünümlü döküm — patron örneği (vitrin / video)" },
    { platform: "threads", ad: "bohdanmotion", puan: 3, neden: "lansman videosu (Polar Browser, 150k+ izlenme) ve her parçasının adım adım dökümü — patron örneği (vitrin / video)" },
    { platform: "threads", ad: "somrat.creates", puan: 3, neden: "konuşan kafa videosunu Claude Opus 5.5'e kurgulatma, ham → kurgulu, prompt paylaşıyor — patron örneği (vitrin / video)" },
    { platform: "threads", ad: "yanliudesign", puan: 3, neden: "Claude ile tamamen kodla (JS) üretilmiş animasyonlu kısa video, müziği dahil — patron örneği (vitrin / video)" },
    { platform: "threads", ad: "codewithnuzair", puan: 3, neden: "Fable 5.2 ile UI tasarım + motion bento grid — patron örneği (vitrin / video)" },
    { platform: "threads", ad: "mik.skuza", puan: 3, neden: "Blender ürün animasyonu / 3D motion — patron örneği (vitrin / video)" },
    { platform: "threads", ad: "mazharadesign", puan: 3, neden: "Claude ile 3D / render gibi görünen işler — patron örneği (vitrin / video)" },
    { platform: "threads", ad: "monokernnn", puan: 3, neden: "AI ile 3D web sitesi, animasyon, arayüz — patron örneği (vitrin / video)" },
    { platform: "threads", ad: "web.love.ed", puan: 3, neden: "Claude ile sinematik 3D / WebGL web siteleri (inşaat, emlak) + nasıl yaptığını madde madde yazıyor — patron örneği (vitrin)" },
    { platform: "threads", ad: "tiinyhost", puan: 3, neden: "fotoğraftan Claude ile 3D ev planı sitesi (emlak) — patron örneği (vitrin)" },
    { platform: "threads", ad: "liam.vibecoder", puan: 3, neden: "fotoğraftan 3D oyuncak-ev görünümlü ev sitesi + prompt paylaşıyor — patron örneği (vitrin)" },
    { platform: "threads", ad: "learnaifaster", puan: 3, neden: "2D kat planından tarayıcıda gezilen 3D ev — patron örneği (vitrin)" },
    { platform: "threads", ad: "craftwork.design", puan: 3, neden: "tasarım / animasyon / 3D skill listeleri — patron örneği (vitrin)" },
    { platform: "threads", ad: "tranmautritam", puan: 3, neden: "3D AI hareket uygulaması (Framer + ajanlar + video) — patron örneği (vitrin)" },
    { platform: "threads", ad: "burakk_kkalkan", puan: 3, neden: "GPT + Three.js + skill ile mimari görselleştirme (Türk) — patron örneği (vitrin)" },
    { platform: "threads", ad: "radityasans.me", puan: 3, neden: "Blender MCP ile ev planı + 3D model karşılaştırması — patron örneği (vitrin)" },
    { platform: "threads", ad: "alang.kun", puan: 3, neden: "AI ile klip / video kurgusu, skill + prompt — patron örneği (vitrin)" },
    { platform: "threads", ad: "wolver_id", puan: 3, neden: "AI moda ürün videosu, storyboard — patron örneği (vitrin)" },
    { platform: "threads", ad: "codeinfoo", puan: 3, neden: "React + Three.js web tasarım örnekleri — patron örneği (vitrin)" },
    { platform: "x", ad: "KanaWorks_AI", puan: 6, neden: "yapay zekâ + Blender / Codex ile sinematik sahneler — patron örneği" },
    { platform: "x", ad: "jdmarten", puan: 6, neden: "'Claude Code + Obsidian' gibi viral ajan kurulum anlatımları — patron örneği" },
    { platform: "threads", ad: "faizintifada", puan: 5, neden: "remotion vs fframes (AI Threads) — patron örneği" },
    { platform: "threads", ad: "_code_and_chill_", puan: 5, neden: "şık dashboard / UI animasyon paylaşımları — patron örneği" },
    { platform: "threads", ad: "boris_cherny", puan: 4, neden: "Claude Code'un yapımcısı" },
    { platform: "threads", ad: "claudeai", puan: 3 },
    { platform: "x", ad: "claudeai", puan: 3 },
    { platform: "x", ad: "AnthropicAI", puan: 3 },
    { platform: "x", ad: "OpenAI", puan: 3 },
    { platform: "x", ad: "GoogleDeepMind", puan: 3 },
    { platform: "x", ad: "GeminiApp", puan: 3 },
    { platform: "threads", ad: "openai", puan: 3 },
  ],
  etiketler: [
    { metin: "#motiondesign", puan: 5 },
    { metin: "#productdemo", puan: 5 },
    { metin: "#productanimation", puan: 5 },
    { metin: "#aftereffects", puan: 5 },
    { metin: "#motiongraphics", puan: 5 },
    { metin: "#reelsvideo", puan: 5 },
    { metin: "#blender", puan: 5 },
    { metin: "Edited by Claude", puan: 5 },
    { metin: "#3dsmax", puan: 5 },
    { metin: "AI render", puan: 5 },
    { metin: "How I build with Claude", puan: 5 },
    { metin: "Claude did this", puan: 5 },
    { metin: "Blender MCP", puan: 5 },
    { metin: "#threejs", puan: 5 },
    { metin: "#webgl", puan: 5 },
    { metin: "AI Art", puan: 5 },
    { metin: "Real Estate", puan: 5 },
    { metin: "#aifashion", puan: 5 },
    { metin: "#productphotography", puan: 5 },
    { metin: "#webar", puan: 5 },
    { metin: "#3dconfigurator", puan: 5 },
    { metin: "#furnituredesign", puan: 5 },
    { metin: "#metaads", puan: 5 },
    { metin: "AI product photo", puan: 5 },
    { metin: "Seedance", puan: 5 },
    { metin: "Higgsfield", puan: 5 },
    { metin: "#aicommercial", puan: 5 },
    { metin: "#storyboard", puan: 5 },
    { metin: "3D website", puan: 5 },
    { metin: "floor plan", puan: 5 },
    { metin: "AI Threads", puan: 5 },
    { metin: "#uianimation", puan: 4 },
    { metin: "#dashboard", puan: 4 },
    { metin: "#dataviz", puan: 3 },
    { metin: "#webdesign", puan: 3 },
    { metin: "#frontend", puan: 3 },
    { metin: "#claudecode", puan: 4 },
    { metin: "#remotion", puan: 4 },
    { metin: "#motiongraphics", puan: 3 },
    { metin: "#buildinpublic", puan: 3 },
    { metin: "#aiagents", puan: 4 },
    { metin: "AI employee", puan: 4 },
    { metin: "voice agent", puan: 4 },
    { metin: "AI receptionist", puan: 3 },
    { metin: "#aivideo", puan: 5 },
    { metin: "#chatgpt", puan: 4 },
    { metin: "#gemini", puan: 4 },
    { metin: "#openai", puan: 3 },
    { metin: "#deepseek", puan: 3 },
    { metin: "#aitools", puan: 4 },
    { metin: "#vibecoding", puan: 4 },
    { metin: "#opensourceai", puan: 3 },
    { metin: "#aifilm", puan: 4 },
    { metin: "#comfyui", puan: 4 },
    { metin: "#veo3", puan: 4 },
    { metin: "#kling", puan: 4 },
    { metin: "#higgsfield", puan: 4 },
    { metin: "#nanobanana", puan: 3 },
    { metin: "AI commercial", puan: 4 },
    { metin: "lip sync AI", puan: 3 },
    // Para ve fırsat gözü (firsat): "şunu kurdum, şu kadar kazanıyor" paylaşımları — yalnız arama terimi, hesap adı değil
    ...["MRR", "paying customers", "first customer", "indie hacker", "#indiehackers", "AI agency", "real estate AI", "side project", "$/mo"].map((metin) => ({ metin, puan: 4 })),
  ],
};

/** Para / fırsat aramaları: puan sıralamasından bağımsız, her turun istemine girer. */
export const PARA_ARAMALARI = [
  '#buildinpublic ("MRR" OR "$/mo" OR "paying customers")',
  '"first customer" (AI OR agent OR automation)',
  '"made $" ("side project" OR "built with AI" OR "vibe coded")',
  '"indie hacker" AI revenue',
  '"AI agency" (clients OR "per month" OR MRR)',
  '"real estate AI" (built OR clients OR revenue)',
  '(AI OR "voice agent" OR chatbot) ("car rental" OR wedding OR photographer OR trucking OR "local business") (clients OR revenue OR MRR)',
];

export async function sosyalHafizaOku(): Promise<SosyalHafiza> {
  let h: SosyalHafiza;
  try {
    h = JSON.parse(await fs.readFile(DOSYA(), "utf8")) as SosyalHafiza;
  } catch {
    return structuredClone(TOHUM);
  }
  // Sonradan eklenen başlangıç hesap / etiketleri de kat (mevcut puanlara dokunmadan)
  for (const t of TOHUM.hesaplar) if (!h.hesaplar.some((x) => x.platform === t.platform && x.ad.toLowerCase() === t.ad.toLowerCase())) h.hesaplar.push({ ...t });
  for (const t of TOHUM.etiketler) if (!h.etiketler.some((x) => x.metin.toLowerCase() === t.metin.toLowerCase())) h.etiketler.push({ ...t });
  h.hesaplar.sort((a, b) => b.puan - a.puan);
  h.etiketler.sort((a, b) => b.puan - a.puan);
  return h;
}

async function yaz(h: SosyalHafiza) {
  h.hesaplar = h.hesaplar.sort((a, b) => b.puan - a.puan).slice(0, 150);
  h.etiketler = h.etiketler.sort((a, b) => b.puan - a.puan).slice(0, 80);
  await fs.mkdir(ILHAM_DIR, { recursive: true });
  await fs.writeFile(DOSYA(), JSON.stringify(h, null, 1), "utf8");
}

const temizAd = (s: string) => s.trim().replace(/^@/, "").replace(/[^A-Za-z0-9_.]/g, "").slice(0, 40);

/** Tur çıktısındaki yeni hesapları ve etiketleri hafızaya kat. */
export async function sosyalOgren(gelen: { hesaplar?: unknown; etiketler?: unknown }): Promise<void> {
  const h = await sosyalHafizaOku();
  if (Array.isArray(gelen.hesaplar)) {
    for (const x of gelen.hesaplar.slice(0, 20)) {
      const o = x as { platform?: string; ad?: string; neden?: string };
      const platform = o.platform === "x" ? "x" : o.platform === "threads" ? "threads" : null;
      const ad = temizAd(String(o.ad ?? ""));
      if (!platform || ad.length < 2) continue;
      const var_ = h.hesaplar.find((y) => y.platform === platform && y.ad.toLowerCase() === ad.toLowerCase());
      if (var_) {
        // Aynı hesap her tur geri söylenince puanı şişmesin: günde en fazla +1
        if (Date.now() - new Date(var_.son ?? 0).getTime() > 20 * 3600e3) var_.puan = Math.min(var_.puan + 1, 20);
        var_.son = new Date().toISOString();
      } else h.hesaplar.push({ platform, ad, puan: 2, neden: String(o.neden ?? "").slice(0, 120), son: new Date().toISOString() });
    }
  }
  if (Array.isArray(gelen.etiketler)) {
    for (const e of gelen.etiketler.slice(0, 20)) {
      const metin = String(e ?? "").trim().slice(0, 40);
      if (metin.length < 2) continue;
      const var_ = h.etiketler.find((y) => y.metin.toLowerCase() === metin.toLowerCase());
      if (var_) var_.puan = Math.min(var_.puan + 1, 20);
      else h.etiketler.push({ metin, puan: 1 });
    }
  }
  // Fikirlerin "paylasim" linklerinden yazarları otomatik takibe al (model sosyal alanı unutsa da)
  for (const f of (await ilhamFikirleri()).slice(0, 40)) {
    const m = (f.paylasim ?? f.url).match(/^https:\/\/(?:www\.)?(threads\.(?:com|net)\/@|x\.com\/|twitter\.com\/)([A-Za-z0-9_.]{2,40})(?:\/|$)/i);
    if (!m) continue;
    const platform = m[1].startsWith("threads") ? "threads" : "x";
    const ad = m[2];
    if (["search", "home", "explore", "i", "hashtag"].includes(ad.toLowerCase())) continue;
    const islenen = new Set(h.islenenFikir ?? []);
    const var_ = h.hesaplar.find((y) => y.platform === platform && y.ad.toLowerCase() === ad.toLowerCase());
    if (!var_) h.hesaplar.push({ platform, ad, puan: 3, neden: f.baslik.slice(0, 100), son: f.tarih });
    else if (!islenen.has(f.id)) {
      // Bu hesabın paylaşımı yine işe yarar bir fikre dönüştü → takipte yükselsin
      var_.puan = Math.min(var_.puan + 1, 25);
      var_.son = f.tarih;
    }
    islenen.add(f.id);
    h.islenenFikir = [...islenen].slice(-1500);
  }
  // Patron oyları: kaynağı bu hesap olan fikre 👍/🚀 → +2, 👎 → -3 (fikrin url'inden)
  const fikirler = await ilhamFikirleri();
  for (const hs of h.hesaplar) {
    const kalip = hs.platform === "x" ? `x.com/${hs.ad.toLowerCase()}/` : `threads.com/@${hs.ad.toLowerCase()}/`;
    const ilgili = fikirler.filter((f) => `${f.url} ${f.paylasim ?? ""}`.toLowerCase().replace(/twitter\.com\//g, "x.com/").replace(/threads\.net\//g, "threads.com/").includes(kalip) && f.oy);
    const oyPuan = ilgili.reduce((t, f) => t + (f.oy === "begenme" ? -3 : 2), 0);
    // Oylar her turda yeniden eklenmesin: yalnız değişen kısım uygulanır
    const fark = oyPuan - (hs.oyPuan ?? 0);
    if (fark) hs.puan = Math.max(-5, Math.min(hs.puan + fark, 25));
    hs.oyPuan = oyPuan;
  }
  // Nöbetçinin aday olarak eklediği (puan 1) ama 7 günde tek fikir getirmeyen hesaplar düşer
  h.hesaplar = h.hesaplar.filter((x) => x.puan > -3 && !(x.puan <= 1 && Date.now() - new Date(x.son ?? 0).getTime() > 7 * 864e5));
  await yaz(h);
}

/**
 * Nöbetçinin gördüğü, çok etkileşim alan ve konusu yapay zekâ olan paylaşımların sahiplerini ADAY olarak takibe al
 * (puan 1). İşe yarar fikir getirirlerse puanları artar; getirmezlerse 7 günde düşerler. Eklenen sayıyı döndürür.
 */
export async function adayHesaplarEkle(adaylar: { platform: "x" | "threads"; ad: string; neden: string }[]): Promise<number> {
  if (!adaylar.length) return 0;
  const h = await sosyalHafizaOku();
  let n = 0;
  for (const a of adaylar) {
    const ad = temizAd(a.ad);
    if (ad.length < 2 || h.hesaplar.some((y) => y.platform === a.platform && y.ad.toLowerCase() === ad.toLowerCase())) continue;
    h.hesaplar.push({ platform: a.platform, ad, puan: 1, neden: `nöbetçi buldu: ${a.neden.slice(0, 90)}`, son: new Date().toISOString() });
    n += 1;
  }
  if (n) await yaz(h);
  return n;
}

/** İstem için: bu tur bakılacak hesaplar (en iyiler + dönüşümlü birkaç yeni) ve etiketler. */
export async function sosyalIstemMetni(tur: number): Promise<string> {
  const h = await sosyalHafizaOku();
  const en = h.hesaplar.slice(0, 8);
  const kalan = h.hesaplar.slice(8);
  const donen = kalan.length ? Array.from({ length: Math.min(6, kalan.length) }, (_, i) => kalan[(tur * 6 + i) % kalan.length]) : [];
  const url = (x: SosyalHesap) => (x.platform === "x" ? `https://x.com/${x.ad}` : `https://www.threads.com/@${x.ad}`);
  const etiket = h.etiketler.slice(0, 15);
  return [
    `**Takip listesi (önce bunların profillerine bak, son paylaşımları oku):**`,
    ...[...en, ...donen].map((x) => `- ${url(x)} (puan ${x.puan}${x.neden ? ` — ${x.neden}` : ""})`),
    ``,
    `**Öğrenilmiş etiketler / konular (aramalarda kullan; X'te min_faves ile, Threads'te serp_type=recent):**`,
    etiket.map((e) => e.metin).join(", "),
    ``,
    `**Para ve fırsat aramaları (firsat projesi — gelir / müşteri iddialı "şunu kurdum" paylaşımları; X'te min_faves:50 ile):**`,
    PARA_ARAMALARI.join(" · "),
  ].join("\n");
}
