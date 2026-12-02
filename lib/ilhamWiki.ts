/**
 * Peri'nin ansiklopedisi (Karpathy "LLM Wiki" yöntemi): fikirler ham kaynak, wiki onların sindirilmiş hali.
 * Sayfalar: hafiza/wiki/<tur>/<slug>.md (Obsidian uyumlu, [[slug]] bağlantılı). Dosyaları yalnız bu modül
 * ve scripts/cron-ilham-wiki.ts yazar; yapay zekâ sadece metin önerir.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "fs";
import path from "path";
import { ILHAM_DIR } from "@/lib/ilham";

export const WIKI_DIR = () => path.join(ILHAM_DIR, "hafiza", "wiki");
export const WIKI_TURLER = [
  { kod: "araclar", ad: "Araçlar", aciklama: "Model, uygulama, kütüphane: ne yapar, kim ne yaptı, bizde nerede işe yarar" },
  { kod: "yontemler", ad: "Yöntemler", aciklama: "Adım adım nasıl yapılır: ajan takımı, viral video, sesli asistan…" },
  { kod: "projeler", ad: "Projelerimiz", aciklama: "Bizim işler: hangi araç / yöntem nerede kullanılır, sıradaki adımlar" },
] as const;
export type WikiTur = (typeof WIKI_TURLER)[number]["kod"];

export type WikiSayfa = { yol: string; tur: WikiTur; slug: string; baslik: string; ozet: string; guncel: string; boyut: number };

const YOL_DESENI = /^(araclar|yontemler|projeler)\/([a-z0-9][a-z0-9-]{1,59})$/;
export const wikiYolGecerli = (yol: string) => YOL_DESENI.test(yol);

/** Basit frontmatter okuyucu (yalnız "anahtar: değer" satırları). */
export function onBilgi(md: string): Record<string, string> {
  const m = md.match(/^---\n([\s\S]*?)\n---/);
  const o: Record<string, string> = {};
  if (!m) return o;
  for (const satir of m[1].split("\n")) {
    const s = satir.match(/^([a-z_]+):\s*(.*)$/i);
    if (s) o[s[1]] = s[2].replace(/^["']|["']$/g, "").trim();
  }
  return o;
}

export function wikiSayfalari(): WikiSayfa[] {
  const kok = WIKI_DIR();
  const l: WikiSayfa[] = [];
  for (const t of WIKI_TURLER) {
    const d = path.join(kok, t.kod);
    if (!existsSync(d)) continue;
    for (const f of readdirSync(d)) {
      if (!f.endsWith(".md")) continue;
      const dosya = path.join(d, f);
      const md = readFileSync(dosya, "utf8");
      const ob = onBilgi(md);
      const slug = f.slice(0, -3);
      l.push({ yol: `${t.kod}/${slug}`, tur: t.kod, slug, baslik: ob.baslik || slug, ozet: ob.ozet || "", guncel: ob.guncel || statSync(dosya).mtime.toISOString().slice(0, 10), boyut: md.length });
    }
  }
  return l.sort((a, b) => a.baslik.localeCompare(b.baslik, "tr"));
}

export function wikiSayfaOku(yol: string): string | null {
  if (!wikiYolGecerli(yol)) return null;
  try {
    return readFileSync(path.join(WIKI_DIR(), `${yol}.md`), "utf8");
  } catch {
    return null;
  }
}

/** Bütün [[bağlantı]]ları (slug ya da tur/slug; "|görünen ad" kısmı atılır). */
export function wikiBaglantilari(md: string): string[] {
  return [...md.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)].map((m) => m[1].trim());
}

/** [[x]] hangi sayfaya gider? (slug tek başına ya da tur/slug) */
export function wikiCoz(hedef: string, sayfalar: WikiSayfa[]): WikiSayfa | null {
  const h = hedef.replace(/\.md$/, "");
  return sayfalar.find((s) => s.yol === h) ?? sayfalar.find((s) => s.slug === h) ?? null;
}

/** index.md (içindekiler) — Obsidian'da ve başka yapay zekâlarda giriş sayfası. */
export function wikiIndexYaz() {
  const s = wikiSayfalari();
  const satirlar = [
    "# 📖 Peri'nin Ansiklopedisi",
    "",
    "İlham Perisi'nin bulduğu yüzlerce fikrin sindirilmiş hali (Karpathy \"LLM Wiki\" yöntemi). Her gece yeni fikirler ilgili sayfalara işlenir; haftada bir eskiyen bilgi kontrol edilir.",
    "Yapay zekâya: bir iş planlamadan önce önce bu sayfayı, sonra ilgili sayfaları oku. Kurallar: [[KURALLAR]].",
    "",
    `_Son güncelleme: ${new Date().toISOString().slice(0, 10)} · ${s.length} sayfa_`,
    "",
  ];
  for (const t of WIKI_TURLER) {
    const l = s.filter((x) => x.tur === t.kod);
    satirlar.push(`## ${t.ad} (${l.length})`, `_${t.aciklama}_`, "");
    satirlar.push(...(l.length ? l.map((x) => `- [[${x.slug}|${x.baslik}]] — ${x.ozet}`) : ["_Henüz yok._"]), "");
  }
  mkdirSync(WIKI_DIR(), { recursive: true });
  writeFileSync(path.join(WIKI_DIR(), "index.md"), `${satirlar.join("\n")}\n`, "utf8");
}

/** log.md'ye tarihli satır ekler (en yeni üstte, en fazla 400 kayıt). */
export function wikiLogEkle(metin: string) {
  const dosya = path.join(WIKI_DIR(), "log.md");
  const eski = existsSync(dosya) ? readFileSync(dosya, "utf8").split("\n").filter((x) => x.startsWith("- ")) : [];
  const yeni = [`- ${new Date().toISOString().slice(0, 16).replace("T", " ")} — ${metin.replace(/\s+/g, " ").trim()}`, ...eski].slice(0, 400);
  writeFileSync(dosya, `# Ansiklopedi günlüğü\n\n${yeni.join("\n")}\n`, "utf8");
}

/** Claude'un (geliştirici) iş bitince bıraktığı notlar — gece wikiye işlenir. */
export const WIKI_GELEN = () => path.join(ILHAM_DIR, "wiki-gelen.jsonl");
