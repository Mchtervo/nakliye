/**
 * İlham turundan ÖNCE sunucuda toplanan taze kaynak paketi (ücretsiz, girişsiz):
 * - AINews (news.smol.ai): X/Twitter'da yapay zekâ dünyasında günün en çok konuşulanları
 * - awesome-claude-code: topluluğun Claude Code eklenti / skill / araç listesi — son turdan beri YENİ eklenenler
 * - GitHub Trending (günlük), Claude Code CHANGELOG son sürümler, Hacker News yükselen Claude/AI haberleri
 * Ekip x.com'a giriş yapamadığı için X nabzını buradan alır.
 */
import { promises as fs } from "fs";
import path from "path";

const UA = { "User-Agent": "Mozilla/5.0 (ilham-perisi)" };

async function getir(url: string, ms = 20000): Promise<string> {
  try {
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(ms) });
    return r.ok ? await r.text() : "";
  } catch {
    return "";
  }
}

const temizle = (h: string) =>
  h
    .replace(/<!\[CDATA\[|\]\]>/g, "")
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|li|h\d|div)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();

/** AINews son 2 sayı: özellikle "Twitter Recap" bölümü. */
async function aiNews(): Promise<string> {
  const rss = await getir("https://news.smol.ai/rss.xml", 30000);
  if (!rss) return "";
  const ogeler = [...rss.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 2);
  return ogeler
    .map((m) => {
      const baslik = temizle(m[1].match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "");
      const link = m[1].match(/<link>([\s\S]*?)<\/link>/)?.[1]?.trim() ?? "";
      const govde = temizle(m[1].match(/<content:encoded>([\s\S]*?)<\/content:encoded>/)?.[1] ?? m[1].match(/<description>([\s\S]*?)<\/description>/)?.[1] ?? "");
      const tw = govde.search(/Twitter Recap/i);
      const parca = (tw >= 0 ? govde.slice(tw) : govde).slice(0, 9000);
      return `### ${baslik} (${link})\n${parca}`;
    })
    .join("\n\n");
}

/** awesome-claude-code: önceki kopyaya göre yeni eklenen satırlar. */
async function awesomeYeni(dizin: string): Promise<string> {
  const md = await getir("https://raw.githubusercontent.com/hesreallyhim/awesome-claude-code/main/README.md", 30000);
  if (!md) return "";
  const dosya = path.join(dizin, "awesome-onceki.md");
  let onceki = "";
  try {
    onceki = await fs.readFile(dosya, "utf8");
  } catch {
    /* ilk tur */
  }
  await fs.writeFile(dosya, md, "utf8");
  const eski = new Set(onceki.split("\n"));
  const satirlar = md.split("\n").filter((l) => /^\s*[-*]\s*\[/.test(l));
  const yeni = onceki ? satirlar.filter((l) => !eski.has(l)) : satirlar.slice(-40);
  return yeni.slice(0, 50).map((l) => l.trim().slice(0, 300)).join("\n");
}

async function githubTrending(): Promise<string> {
  const h = await getir("https://github.com/trending?since=daily");
  if (!h) return "";
  return [...h.matchAll(/<article class="Box-row">([\s\S]*?)<\/article>/g)]
    .slice(0, 25)
    .map((m) => {
      const repo = m[1].match(/<h2[^>]*>\s*<a[^>]*href="\/([^"/]+\/[^"/]+)"/)?.[1] ?? "";
      const acik = temizle(m[1].match(/<p class="col-9[^"]*"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? "").slice(0, 200);
      const bugun = temizle(m[1].match(/([\d,]+) stars today/)?.[0] ?? "");
      return repo ? `- github.com/${repo} — ${acik} (${bugun})` : "";
    })
    .filter(Boolean)
    .join("\n");
}

async function claudeCodeDegisiklik(): Promise<string> {
  const md = await getir("https://raw.githubusercontent.com/anthropics/claude-code/main/CHANGELOG.md");
  if (!md) return "";
  const bolumler = md.split(/\n(?=## )/).slice(1, 4);
  return bolumler.join("\n").replace(/^## /gm, "### ").slice(0, 5000);
}

async function hackerNews(): Promise<string> {
  const gun = Math.floor(Date.now() / 1000) - 3 * 86400;
  const j = await getir(
    `https://hn.algolia.com/api/v1/search?query=claude&tags=story&numericFilters=${encodeURIComponent(`points>80,created_at_i>${gun}`)}&hitsPerPage=20`
  );
  try {
    const d = JSON.parse(j) as { hits: { title: string; url?: string; points: number; objectID: string }[] };
    return d.hits.map((x) => `- ${x.title} (${x.points} puan) ${x.url ?? `https://news.ycombinator.com/item?id=${x.objectID}`}`).join("\n");
  } catch {
    return "";
  }
}

type Depo = { full_name: string; html_url: string; description: string | null; stargazers_count: number; created_at: string };

/**
 * Gizli cevherler: son 21 günde açılmış, henüz az bilinen (10–600 yıldız) depolar. Her tur yıldızlar
 * kaydedilir; bir sonraki turda "günde kaç yıldız" hızıyla sıralanır → patlamak üzere olanlar.
 */
async function gizliCevherler(dizin: string): Promise<string> {
  const tarih = new Date(Date.now() - 21 * 864e5).toISOString().slice(0, 10);
  const konular = [
    "claude", "claude-code", "mcp", "ai-agent", "openai", "gemini", "llm app", "deepseek", "qwen", "agents", "llm automation", "whatsapp ai", "telegram bot ai",
    "browser agent", "voice agent", "ai crm", "logistics ai", "instagram automation", "video editing ai", "ocr llm",
    "ai receptionist", "ai employee", "sales agent", "phone call agent", "whatsapp agent",
    "comfyui", "text-to-video", "lip sync", "ai avatar", "ai video generation", "image generation workflow",
  ];
  const sonuc = new Map<string, Depo>();
  for (const [i, k] of konular.entries()) {
    // Girişsiz GitHub araması dakikada 10 ile sınırlı → aralıklı sor
    if (i > 0) await new Promise((r) => setTimeout(r, 6500));
    const q = encodeURIComponent(`${k} created:>${tarih} stars:10..600`);
    const j = await getir(`https://api.github.com/search/repositories?q=${q}&sort=stars&order=desc&per_page=15`, 15000);
    try {
      for (const d of (JSON.parse(j) as { items?: Depo[] }).items ?? []) sonuc.set(d.full_name, d);
    } catch {
      /* oran sınırı vb. */
    }
  }
  // Sahte yıldızlı virüs tuzakları: "free download / portable setup / crack / x64 installer" vb.
  const TUZAK = /\b(download|free\s*download|portable|setup|installer|crack(ed)?|keygen|activat(or|ion)|license\s*key|cheat|aimbot|spoofer|executor|x64|win(dows)?\s*(x64|edition)|pro\s*edition|studio\s*edition|full\s*version|hack\s*tool|unlocker|bypass)\b/i;
  // "X Pro for Windows 10/11", "Uberduck Pro 2026" — ücretli ünlü programların sahte "masaüstü sürümleri"
  const SAHTE_SURUM = /(for\s+windows|windows\s*1[01]|pro\s*20\d\d|-pro(-20\d\d)?$|mac\s*os\s*(x|app)\s*free)/i;
  for (const [ad, d] of sonuc) {
    const m = `${d.full_name} ${d.description ?? ""}`;
    if (TUZAK.test(m) || SAHTE_SURUM.test(m) || SAHTE_SURUM.test(d.full_name.split("/")[1] ?? "")) sonuc.delete(ad);
  }
  if (sonuc.size === 0) return "";
  const dosya = path.join(dizin, "github-yildiz.json");
  let onceki: Record<string, { y: number; t: number }> = {};
  try {
    onceki = JSON.parse(await fs.readFile(dosya, "utf8"));
  } catch {
    /* ilk tur */
  }
  const simdi = Date.now();
  const yeniKayit: Record<string, { y: number; t: number }> = { ...onceki };
  const satirlar = [...sonuc.values()].map((d) => {
    const o = onceki[d.full_name];
    const gunHiz = o && simdi > o.t ? ((d.stargazers_count - o.y) / ((simdi - o.t) / 864e5)) : null;
    const yasGun = Math.max(1, (simdi - new Date(d.created_at).getTime()) / 864e5);
    // İlk görüşte ortalama hız (yıldız / gün yaşı), sonra gerçek ölçülen hız
    const hiz = gunHiz ?? d.stargazers_count / yasGun;
    if (!o) yeniKayit[d.full_name] = { y: d.stargazers_count, t: simdi };
    else if (simdi - o.t > 20 * 3600e3) yeniKayit[d.full_name] = { y: d.stargazers_count, t: simdi };
    return { d, hiz, olculdu: gunHiz !== null };
  });
  await fs.writeFile(dosya, JSON.stringify(yeniKayit), "utf8");
  return satirlar
    .sort((a, b) => b.hiz - a.hiz)
    .slice(0, 25)
    .map(
      ({ d, hiz, olculdu }) =>
        `- ${d.html_url} — ${(d.description ?? "").slice(0, 160)} (${d.stargazers_count}★, ${olculdu ? "ölçülen" : "ortalama"} hız ≈ ${hiz.toFixed(1)}★/gün, açılış ${d.created_at.slice(0, 10)})`
    )
    .join("\n");
}

/**
 * Viral Claude eklentileri: son 30 günde açılıp HIZLA yıldız toplayan Claude Code eklentileri / skill'ler /
 * MCP sunucuları / alt ajanlar (gizli cevherlerin tersine: büyükler, "dünyayı sallayanlar"). Gün başına yıldıza göre.
 */
async function viralEklentiler(): Promise<string> {
  const tarih = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const sorgular = ["claude code plugin", "claude skills", "claude code skill", "mcp server", "claude subagents", "claude code hooks", "agent skills", "codex cli plugin"];
  const sonuc = new Map<string, Depo>();
  for (const [i, k] of sorgular.entries()) {
    await new Promise((r) => setTimeout(r, i === 0 ? 7000 : 6500)); // GitHub arama sınırı (dakikada 10)
    const q = encodeURIComponent(`${k} created:>${tarih} stars:>80`);
    const j = await getir(`https://api.github.com/search/repositories?q=${q}&sort=stars&order=desc&per_page=12`, 15000);
    try {
      for (const d of (JSON.parse(j) as { items?: Depo[] }).items ?? []) sonuc.set(d.full_name, d);
    } catch {
      /* oran sınırı vb. */
    }
  }
  const gunluk = (d: Depo) => d.stargazers_count / Math.max(1, (Date.now() - new Date(d.created_at).getTime()) / 864e5);
  return [...sonuc.values()]
    .filter((d) => !/\b(download|crack|keygen|portable|installer)\b/i.test(`${d.full_name} ${d.description ?? ""}`))
    .sort((a, b) => gunluk(b) - gunluk(a))
    .slice(0, 15)
    .map((d) => `- ${d.html_url} — ${d.stargazers_count}★ (günde ~${Math.round(gunluk(d))}★, açılış ${d.created_at.slice(0, 10)}) — ${(d.description ?? "").slice(0, 160)}`)
    .join("\n");
}

/** VİTRİN: Show HN — insanların "yaptım, bakın" diye gösterdiği yapay zekâ işleri (son 3 gün). */
async function showHN(): Promise<string> {
  const gun = Math.floor(Date.now() / 1000) - 3 * 86400;
  const j = await getir(`https://hn.algolia.com/api/v1/search?tags=show_hn&numericFilters=${encodeURIComponent(`points>25,created_at_i>${gun}`)}&hitsPerPage=60`);
  try {
    const d = JSON.parse(j) as { hits: { title: string; url?: string; points: number; objectID: string }[] };
    const yz = /\b(ai|llm|gpt|claude|gemini|agents?|mcp|codex|cursor|openai|whisper|voice|video|image|diffusion|automation|n8n|model)\b/i;
    return d.hits
      .filter((x) => yz.test(x.title))
      .slice(0, 15)
      .map((x) => `- ${x.title} (${x.points} puan) ${x.url ?? ""} · tartışma: https://news.ycombinator.com/item?id=${x.objectID}`)
      .join("\n");
  } catch {
    return "";
  }
}

/** VİTRİN: Product Hunt son çıkanlar — hazır ürün; yalnız "aynısını kendimiz yaparız" diyebileceklerimiz alınır. */
async function productHunt(): Promise<string> {
  const x = await getir("https://www.producthunt.com/feed");
  const l: string[] = [];
  for (const m of x.matchAll(/<entry>[\s\S]*?<link rel="alternate" type="text\/html" href="([^"]+)"\/>[\s\S]*?<title>([^<]+)<\/title>[\s\S]*?<content type="html">([\s\S]*?)<\/content>/g)) {
    const aciklama = m[3].replace(/&lt;[\s\S]*?&gt;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").replace(/Discussion \| Link/, "").trim().slice(0, 160);
    l.push(`- ${m[2].trim()} — ${aciklama} ${m[1]}`);
    if (l.length >= 25) break;
  }
  return l.join("\n");
}

export async function kaynakPaketi(dizin: string): Promise<string> {
  const [ai, aw, gh, cc, hn, [gc, ve], shn, ph] = await Promise.all([
    aiNews(),
    awesomeYeni(dizin),
    githubTrending(),
    claudeCodeDegisiklik(),
    hackerNews(),
    gizliCevherler(dizin).then(async (g) => [g, await viralEklentiler()] as const),
    showHN(),
    productHunt(),
  ]);
  const b = (baslik: string, icerik: string) => (icerik ? `## ${baslik}\n${icerik}\n` : "");
  return [
    b("VİTRİN — Show HN: insanların yapay zekâyla yapıp 'bakın yaptım' diye gösterdikleri (son 3 gün)", shn),
    b("VİTRİN — Product Hunt son çıkanlar (yalnız aynısını kendimiz yapabileceklerimizi al)", ph),
    b("GİZLİ CEVHERLER — GitHub'da henüz az bilinen ama hızla yıldız toplayan yeni projeler (en hızlı önce)", gc),
    b("VİRAL CLAUDE EKLENTİLERİ — son 30 günde patlayan Claude Code eklenti / skill / MCP / alt ajan depoları (günde en çok yıldız alan önce)", ve),
    b("AINews — X/Twitter'da yapay zekâ dünyasının son günleri (en çok konuşulanlar)", ai),
    b("awesome-claude-code — topluluğun Claude Code listesine YENİ eklenenler (eklenti, skill, araç)", aw),
    b("GitHub Trending — bugün en çok yıldız alanlar", gh),
    b("Claude Code son sürüm notları", cc),
    b("Hacker News — son 3 günün yükselen Claude / yapay zekâ haberleri", hn),
  ]
    .filter(Boolean)
    .join("\n");
}
