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

export async function kaynakPaketi(dizin: string): Promise<string> {
  const [ai, aw, gh, cc, hn] = await Promise.all([aiNews(), awesomeYeni(dizin), githubTrending(), claudeCodeDegisiklik(), hackerNews()]);
  const b = (baslik: string, icerik: string) => (icerik ? `## ${baslik}\n${icerik}\n` : "");
  return [
    b("AINews — X/Twitter'da yapay zekâ dünyasının son günleri (en çok konuşulanlar)", ai),
    b("awesome-claude-code — topluluğun Claude Code listesine YENİ eklenenler (eklenti, skill, araç)", aw),
    b("GitHub Trending — bugün en çok yıldız alanlar", gh),
    b("Claude Code son sürüm notları", cc),
    b("Hacker News — son 3 günün yükselen Claude / yapay zekâ haberleri", hn),
  ]
    .filter(Boolean)
    .join("\n");
}
