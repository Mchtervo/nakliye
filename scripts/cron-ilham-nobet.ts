/**
 * Peri'nin NÖBETÇİSİ: gündüz ~10 dakikada bir X ve Threads'e bakar, yapay zekâ ile yapılmış işlerden
 * etkileşim almaya başlamış YENİ paylaşımları toplar (nobet.json → kuyruk).
 * Claude KULLANMAZ (kota harcamaz): düz tarayıcı, yalnız OKUR — tıklama / beğeni / yazma yok.
 * Kuyruğu saatlik hızlı tur (Claude) inceler; çok patlayan paylaşım görülürse hızlı turu hemen tetikler.
 *   npm run -s ts -- scripts/cron-ilham-nobet.ts
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "fs";
import path from "path";
import { ILHAM_DIR } from "@/lib/ilham";
import { NOBET_DOSYA, NOBET_TETIK, type Nobet, type NobetPaylasim } from "@/lib/ilhamNobet";

const FB_DIZIN = process.env.FB_DIZIN || "/home/yukavci/fbtest";
const BOMBA = 2000; // bu kadar beğeni → hızlı turu hemen başlat
const TETIK_ARA_DK = 45; // iki tetik arası en az

const X_ARAMALAR = [
  '("claude code" OR "built with claude" OR "claude skills" OR "mcp server" OR "claude plugin") min_faves:150',
  '("ai agent" OR "agent team" OR "ai agents" OR "ai employee" OR "vibe coded" OR "built with ai") min_faves:300',
  '(gpt OR chatgpt OR codex OR gemini OR "nano banana" OR veo OR kling OR seedance OR sora) (built OR made OR workflow OR demo OR "open source") min_faves:300',
  '(n8n OR "voice agent" OR elevenlabs OR "ai automation" OR "whatsapp ai") min_faves:200',
  '("open source" OR github) (agent OR llm OR "ai tool") (launched OR released OR built) min_faves:400',
  // Patron örnekleri: "X + Y = sonuç" birleştirmeleri ve "adım adım nasıl kurdum" anlatımları
  '("claude code" OR codex OR cursor OR gemini) (obsidian OR blender OR notion OR figma OR unreal OR "after effects" OR n8n OR excel) min_faves:300',
  '("step by step" OR "how to build" OR "here\'s how" OR "full guide" OR tutorial) ("ai agent" OR "ai agents" OR claude OR autonomous OR codex) min_faves:500',
  '(blender OR "3d" OR unreal OR "after effects" OR cinematic) (codex OR claude OR gpt OR "ai video" OR kling OR veo) min_faves:500',
  '("a month" OR "/month" OR mrr OR "per month") ("claude code" OR "ai agent" OR "built with ai" OR "vibe coded") min_faves:500',
  // VİTRİN: insanların yapay zekâyla yaptığı ve sonucunu gösterdiği işler (patronun asıl istediği)
  '("I built" OR "I made" OR "we built" OR "just shipped" OR "we automated") (claude OR gpt OR gemini OR "ai agent" OR n8n OR codex) (app OR automation OR system OR workflow OR business) min_faves:300',
  '("made with" OR "created with" OR "generated with" OR "100% ai") (kling OR veo OR seedance OR sora OR runway OR midjourney OR "nano banana" OR higgsfield) min_faves:500',
  '("ai ad" OR "ai commercial" OR "ai video" OR "ai influencer" OR "ai ugc") (made OR created OR workflow OR results) min_faves:500',
];
const THREADS_ARAMALAR = ["claude code", "ai agent", "chatgpt", "gemini ai", "ai automation", "vibe coding", "yapay zeka", "built with ai", "ai video", "n8n otomasyon"];
/** Vitrin (patron örnekleri: Claude ile 3D ev sitesi, Blender MCP, AI moda videosu…): en çok beğenilenler ("top") aranır */
const THREADS_VITRIN = ["how I build with claude", "claude did this", "blender mcp", "three.js ai", "3d website claude", "ai website design", "floor plan 3d ai", "ai fashion video", "ai product video", "ai art", "made with ai", "claude fable", "gemini neon", "vibe coded app", "ai dashboard", "claude video edit", "edited by claude", "motion design ai", "product demo video", "launch video breakdown", "remotion video", "after effects ai", "reels edit ai", "ai render 3ds max", "sketch to render ai", "made with claude animation", "bento grid fable", "I built this with ai", "ai generated website", "ai ui design", "ai animation", "ai commercial", "ai automation workflow", "ai agent built", "before after ai", "raw vs edited", "prompt in comments", "made this with claude", "made this with gemini", "made this with chatgpt", "ai 3d model", "ai interior design", "ai architecture", "ai product photography", "product photo to studio ai", "furniture render ai", "ai furniture photo", "webar furniture", "ar product placement web", "3d product configurator", "three.js configurator", "model-viewer ar", "gaussian splat website", "scroll animation website gsap", "meta ads creative ai", "ai ad creatives", "corporate video ai", "factory brand film", "blender to seedance", "seedance 2.5 reference", "higgsfield blender", "ai commercial workflow", "ai ad film breakdown", "claude code video agent", "viral content agent", "ai scriptwriter agent", "youtube automation claude", "remotion cinematic", "drone commercial script", "ai storyboard to video", "ai hack", "ai tips and tricks", "ai side project", "I automated my business", "ai for small business", "open source ai app", "built this weekend ai", "ai tool I made", "yapay zeka ile yaptım", "yapay zeka uygulama yaptım", "build in public ai", "ai side project revenue", "ai agency clients", "first paying customer ai", "yapay zeka ile para kazandım"];
// Kısa kelimeler TAM kelime ("ai" → "said" değil), uzunlar kök
const KONU = /\b(ai|a\.i|llm|llms|mcp|gpt|gpts|n8n|veo|sora|flux|grok|qwen|kimi|codex|cursor|claude|fable|astra|blender|three\.?js|webgl|webxr|gsap|spline|splat\w*|configurator|nano ?banana|seedance|higgsfield|hyperframes|chatgpt|openai|gemini|deepseek|kling|runway|midjourney|elevenlabs|remotion|seedance|agents?|agentic|ajan|vibe[- ]?cod\w*|yapay zek\w*|otomasyon|automation|automate[ds]?)\b/i;
const YAS_SAAT = 48; // bundan eski paylaşım alınmaz (profil sabitleri, eski Threads sonuçları)
const BOMBA_SAAT = 12; // patlayan sayılması için en fazla bu kadar yeni olmalı

/** Paylaşım tarihi biliniyorsa en fazla `saat` saatlik mi (tarih yoksa alma). */
const tazeMi = (iso: string, saat = YAS_SAAT) => Boolean(iso) && Date.now() - new Date(iso).getTime() < saat * 3600e3;

function oku(): Nobet {
  try {
    return JSON.parse(readFileSync(NOBET_DOSYA(), "utf8")) as Nobet;
  } catch {
    return { gorulen: [], kuyruk: [], tur: 0 };
  }
}

/** "1.234", "12,5 B", "3.4K", "1,2 Mn" → sayı */
function sayiCoz(s: string): number {
  const m = s.replace(/ /g, " ").match(/(\d[\d.,]*)\s*(k|b|bin|m|mn)?\b/i);
  if (!m) return 0;
  const kat = /^(k|b|bin)$/i.test(m[2] ?? "") ? 1e3 : /^(m|mn)$/i.test(m[2] ?? "") ? 1e6 : 1;
  const ham = kat > 1 ? Number(m[1].replace(",", ".")) : Number(m[1].replace(/[.,]/g, ""));
  return Math.round((Number.isFinite(ham) ? ham : 0) * kat);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function playwright(): Promise<any> {
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync(`${FB_DIZIN}/tarayici`)) process.env.PLAYWRIGHT_BROWSERS_PATH = `${FB_DIZIN}/tarayici`;
  return import(/* webpackIgnore: true */ `${FB_DIZIN}/node_modules/playwright/index.mjs`);
}

async function main() {
  const saat = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Istanbul", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  if (saat < 8 && !process.argv.includes("--zorla")) return console.log("Nöbetçi: gece — bakılmadı");
  const oturum = path.join(ILHAM_DIR, "oturum.json");
  if (!existsSync(oturum)) return console.log("Nöbetçi: oturum dosyası yok");

  const n = oku();
  n.tur = (n.tur ?? 0) + 1;
  const gorulen = new Set(n.gorulen);
  const yeni: NobetPaylasim[] = [];
  const simdi = new Date().toISOString();
  const durum: string[] = [];

  // Sosyal hafızadaki en iyi hesaplardan sıradaki (X)
  const hafiza = await import("@/lib/ilhamSosyal").then((m) => m.sosyalHafizaOku()).catch(() => null);
  const hesaplar = (hafiza?.hesaplar ?? []).filter((x) => x.platform === "x").slice(0, 40).map((x) => x.ad);
  const tHesaplar = (hafiza?.hesaplar ?? []).filter((x) => x.platform === "threads").slice(0, 30).map((x) => x.ad);

  const xSayfalar = [
    `https://x.com/search?q=${encodeURIComponent(X_ARAMALAR[(n.tur * 2) % X_ARAMALAR.length])}&f=live`,
    `https://x.com/search?q=${encodeURIComponent(X_ARAMALAR[(n.tur * 2 + 1) % X_ARAMALAR.length])}&f=live`,
    // Takip listesinden her tur 2 X hesabı (sırayla hepsi dolaşılır)
    ...(hesaplar.length ? [`https://x.com/${hesaplar[(n.tur * 2) % hesaplar.length]}`] : []),
    ...(hesaplar.length > 1 ? [`https://x.com/${hesaplar[(n.tur * 2 + 1) % hesaplar.length]}`] : []),
  ];
  // 2026-12-15 hesap koruma: X engel (403) verdiyse 24 saat X'e HİÇ gidilmez (her 10 dk ret = hesabı işaretletir)
  const xEngel = (n as { xEngel?: string }).xEngel;
  if (xEngel && Date.now() - new Date(xEngel).getTime() < 24 * 3600e3) { xSayfalar.length = 0; durum.push("x:bekleme24s"); }
  // Threads: bir tur arama, bir tur takip listesindeki bir hesabın profili
  // Her tur: 1 vitrin araması (en beğenilenler) + sırayla 1 normal arama ya da takip listesinden 1 hesap
  const threadsSayfalar = [
    `https://www.threads.com/search?q=${encodeURIComponent(THREADS_VITRIN[n.tur % THREADS_VITRIN.length])}`,
    n.tur % 2 === 1 && tHesaplar.length
      ? `https://www.threads.com/@${tHesaplar[Math.floor(n.tur / 2) % tHesaplar.length]}`
      : `https://www.threads.com/search?q=${encodeURIComponent(THREADS_ARAMALAR[n.tur % THREADS_ARAMALAR.length])}&serp_type=recent`,
  ];

  const { chromium } = await playwright();
  const tarayici = await chromium.launch({ headless: true });
  try {
    const bag = await tarayici.newContext({ storageState: oturum, locale: "en-US", viewport: { width: 1280, height: 1600 } });
    // Kendi sunucumuza ve dosya indirmeye kapalı; sadece okuma
    await bag.route(/^(https?:\/\/(127\.0\.0\.1|localhost|195\.85\.207\.64)|file:)/, (r: { abort: () => Promise<void> }) => r.abort());
    const sayfa = await bag.newPage();

    for (const adres of xSayfalar) {
      try {
        const yanit = await sayfa.goto(adres, { waitUntil: "domcontentloaded", timeout: 30000 });
        // X (Cloudflare) başsız tarayıcıya 403 veriyor (2026-12-13 teşhis: oturumsuz da 403) — boşuna bekleme, durumu açık yaz
        if (yanit?.status() === 403 || /\/account\/access/.test(sayfa.url())) {
          durum.push("x:engel403");
          break;
        }
        await sayfa.waitForSelector('article[data-testid="tweet"]', { timeout: 15000 }).catch(() => null);
        if (/\/login|\/i\/flow|\/account\/access/.test(sayfa.url())) {
          durum.push("x:dustu");
          break;
        }
        await sayfa.mouse.wheel(0, 2500);
        await sayfa.waitForTimeout(1500);
        const l = (await sayfa.$$eval('article[data-testid="tweet"]', (arts: Element[]) =>
          arts.map((a) => {
            const link = [...a.querySelectorAll('a[href*="/status/"]')].map((x) => x.getAttribute("href") ?? "").find((h) => /^\/[^/]+\/status\/\d+$/.test(h));
            return {
              link,
              metin: (a.querySelector('[data-testid="tweetText"]') as HTMLElement | null)?.innerText ?? "",
              begeni: a.querySelector('[data-testid="like"],[data-testid="unlike"]')?.getAttribute("aria-label") ?? "",
              zaman: a.querySelector("time")?.getAttribute("datetime") ?? "",
            };
          })
        )) as { link?: string; metin: string; begeni: string; zaman: string }[];
        for (const t of l) {
          if (!t.link) continue;
          const url = `https://x.com${t.link}`;
          if (gorulen.has(url) || !KONU.test(t.metin) || t.metin.length < 40 || !tazeMi(t.zaman)) continue;
          gorulen.add(url);
          yeni.push({ url, platform: "x", yazar: t.link.split("/")[1], metin: t.metin.slice(0, 500), begeni: sayiCoz(t.begeni), goruldu: simdi, zaman: t.zaman });
        }
        durum.push(`x:${l.length}`);
      } catch (e) {
        const m = e instanceof Error ? e.message : "";
        if (/ERR_HTTP_RESPONSE_CODE_FAILURE/.test(m)) {
          durum.push("x:engel403");
          break;
        }
        durum.push(`x:hata ${m.slice(0, 60)}`);
      }
      await sayfa.waitForTimeout(2000 + Math.random() * 3000);
    }

    for (const threadsSayfa of threadsSayfalar) try {
      await sayfa.goto(threadsSayfa, { waitUntil: "domcontentloaded", timeout: 30000 });
      await sayfa.waitForSelector('a[href*="/post/"]', { timeout: 15000 }).catch(() => null);
      await sayfa.mouse.wheel(0, 2500);
      await sayfa.waitForTimeout(1500);
      const l = (await sayfa.$$eval('a[href*="/post/"]', (as: Element[]) => {
        const gor = new Set<string>();
        const c: { link: string; metin: string; zaman: string }[] = [];
        for (const a of as) {
          const h = (a.getAttribute("href") ?? "").split("?")[0];
          if (!/^\/@[^/]+\/post\/[^/]+$/.test(h) || gor.has(h)) continue;
          gor.add(h);
          let k: Element | null = a;
          for (let i = 0; i < 7 && k?.parentElement; i++) {
            k = k.parentElement;
            if ((k as HTMLElement).innerText.length > 120) break;
          }
          c.push({ link: h, metin: ((k as HTMLElement | null)?.innerText ?? "").slice(0, 700), zaman: k?.querySelector("time")?.getAttribute("datetime") ?? "" });
        }
        return c;
      })) as { link: string; metin: string; zaman: string }[];
      if (!l.length && /login/.test(sayfa.url())) durum.push("threads:dustu");
      for (const t of l.slice(0, 25)) {
        const url = `https://www.threads.com${t.link}`;
        if (gorulen.has(url) || !KONU.test(t.metin) || t.metin.length < 80) continue;
        // Threads beğeni sayısı metnin sonundaki sayılardan (kesin değil); en büyüğünü al
        const sayilar = [...t.metin.matchAll(/(?:^|\n)(\d[\d.,]*\s*(?:K|B|bin|M)?)(?:\n|$)/gi)].map((m) => sayiCoz(m[1]));
        const begeni = sayilar.length ? Math.max(...sayilar) : 0;
        // Taze olmalı; çok beğenilmiş vitrin işleri 45 güne kadar alınır
        if (!tazeMi(t.zaman) && !(begeni >= 300 && tazeMi(t.zaman, 45 * 24))) continue;
        gorulen.add(url);
        yeni.push({ url, platform: "threads", yazar: t.link.split("/")[1].replace("@", ""), metin: t.metin.slice(0, 500), begeni, goruldu: simdi, zaman: t.zaman });
      }
      durum.push(`threads:${l.length}`);
      await sayfa.waitForTimeout(2000 + Math.random() * 3000);
    } catch (e) {
      durum.push(`threads:hata ${e instanceof Error ? e.message.slice(0, 60) : ""}`);
    }
    await bag.close();
  } finally {
    await tarayici.close();
  }

  // Kuyruk: en çok beğenilen önce, en fazla 80; görülenler 4000
  n.kuyruk = [...yeni, ...n.kuyruk].sort((a, b) => b.begeni - a.begeni).slice(0, 80);
  n.gorulen = [...gorulen].slice(-4000);
  n.son = simdi;
  n.sonDurum = durum.join(" ");
  if (durum.includes("x:engel403")) (n as { xEngel?: string }).xEngel = simdi;
  // Çok etkileşim alan yapay zekâ paylaşımlarının sahiplerini aday olarak takibe al (tur başına en fazla 3)
  const adaylar = yeni
    .filter((p) => p.begeni >= 1000 && p.metin.length >= 80)
    .slice(0, 3)
    .map((p) => ({ platform: p.platform, ad: p.yazar, neden: p.metin.replace(/\s+/g, " ") }));
  const eklenen = await import("@/lib/ilhamSosyal").then((m) => m.adayHesaplarEkle(adaylar)).catch(() => 0);
  if (eklenen) durum.push(`takibe+${eklenen}`);
  const bomba = yeni.filter((p) => p.begeni >= BOMBA && tazeMi(p.zaman ?? "", BOMBA_SAAT));
  const tetikSerbest = !n.tetik || Date.now() - new Date(n.tetik).getTime() > TETIK_ARA_DK * 60e3;
  if (bomba.length && tetikSerbest && saat >= 8) {
    n.tetik = simdi;
    writeFileSync(NOBET_TETIK(), bomba.map((p) => p.url).join("\n"));
  }
  // Bu arada hızlı tur kuyruktan bir şey düştüyse onu geri getirmeyelim: diskteki güncel kuyruğa ekle
  const guncel = oku();
  if (guncel.son) n.kuyruk = [...yeni, ...guncel.kuyruk.filter((p) => !yeni.some((y) => y.url === p.url))].sort((a, b) => b.begeni - a.begeni).slice(0, 80);
  writeFileSync(`${NOBET_DOSYA()}.tmp`, JSON.stringify(n));
  renameSync(`${NOBET_DOSYA()}.tmp`, NOBET_DOSYA());
  console.log(`Nöbetçi: ${yeni.length} yeni paylaşım (kuyrukta ${n.kuyruk.length}) — ${n.sonDurum}${bomba.length ? ` — PATLAYAN ${bomba.length}, hızlı tur tetiklendi` : ""}`);
}

main().then(
  () => process.exit(),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
);
