/**
 * İlham ekibi: sunucuda Claude Code (aylık üyelik anahtarıyla) 4 saatte bir dünyayı tarar,
 * bulduğu fikirleri ILHAM_DIR/fikirler.json'a yazar. Panel "İlham" sayfası buradan okur.
 * Veritabanı kullanılmaz (şema değişikliği yok); dosya sunucuda kalır.
 */
import { promises as fs, existsSync, readdirSync, readFileSync, statSync } from "fs";
import path from "path";

export const ILHAM_DIR = process.env.ILHAM_DIR || "/home/yukavci/ilham";
const DOSYA = () => path.join(ILHAM_DIR, "fikirler.json");
const TURLAR = () => path.join(ILHAM_DIR, "turlar.json");
const AZAMI = 600;

export type IlhamKategori = "claude" | "github" | "x" | "dunya";

export type IlhamProje = { anahtar: string; ad: string; ikon: string; renk: string; ozet: string; ozellikler: string[]; dertler: string[]; teknoloji: string };

/** Projelerimiz (deploy/ilham/projeler.json — yeni proje eklemek için oraya yaz). */
export function ilhamProjeleri(): IlhamProje[] {
  try {
    return JSON.parse(readFileSync(path.join(process.cwd(), "deploy/ilham/projeler.json"), "utf8")) as IlhamProje[];
  } catch {
    return [];
  }
}

export type IlhamFikir = {
  id: string;
  tarih: string; // ISO
  baslik: string;
  kategori: IlhamKategori;
  url: string;
  ne_yapmislar: string;
  bize_fikir: string;
  fayda: number;
  zorluk: number;
  etiketler: string[];
  /** Hangi projelerimize yarar (eski kayıtlarda yok → yukavci) */
  projeler?: string[];
  /** 3-5 adımlık uygulama planı */
  nasil?: string[];
  /** Tahmini süre: "1 saat", "1 gün", "1 hafta" */
  sure?: string;
  /** Ne kadar ses getirdi: "12k★", "X'te 3k beğeni", "aylık $18k" */
  etki?: string;
  /** Nasıl kurulmuş: modeller, araçlar, mimari, maliyet */
  nasil_yapilmis?: string;
  /** Hedef sektör (ajans / satılabilir çözüm fikirlerinde) */
  sektor?: string;
  /** Bomba fırsat: Türkiye'de durumu ("TR'de yok" / "TR'de az var") */
  firsat?: string;
  /** Örnek görsel (kaynağın og:image'ı ya da ekibin verdiği doğrudan görsel) */
  gorsel?: string;
  /** Fikrin görüldüğü sosyal medya paylaşımı (X / Threads) */
  paylasim?: string;
  /** Patronun oyu — ekip bir sonraki turda buna göre ayar çeker */
  oy?: IlhamOy;
  /** "Peri'ye sor" ile gelen özel araştırmanın konusu */
  konu?: string;
};

export type IlhamOy = "begen" | "begenme" | "yap";

export type IlhamTur = { tarih: string; odak: string; ozet: string; adet: number; sureSn: number; hata?: string; konu?: string };

async function jsonOku<T>(dosya: string, bos: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(dosya, "utf8")) as T;
  } catch {
    return bos;
  }
}

async function jsonYaz(dosya: string, veri: unknown) {
  await fs.mkdir(path.dirname(dosya), { recursive: true });
  const gecici = `${dosya}.tmp`;
  await fs.writeFile(gecici, JSON.stringify(veri, null, 1), "utf8");
  await fs.rename(gecici, dosya);
}

export const ilhamFikirleri = () => jsonOku<IlhamFikir[]>(DOSYA(), []);
export const ilhamTurlari = () => jsonOku<IlhamTur[]>(TURLAR(), []);

const KATEGORI: IlhamKategori[] = ["claude", "github", "x", "dunya"];
const sinirla = (n: unknown) => Math.min(5, Math.max(1, Math.round(Number(n) || 3)));
const metin = (v: unknown, uz: number) => (typeof v === "string" ? v.trim().slice(0, uz) : "");

/** Model çıktısını doğrular; bozuk / linksiz / tekrar eden fikirleri atar. Eklenen sayıyı döndürür. */
export async function ilhamEkle(ham: unknown[], tur: Omit<IlhamTur, "adet">): Promise<number> {
  const projeAnahtar = new Set(ilhamProjeleri().map((p) => p.anahtar));
  const mevcut = await ilhamFikirleri();
  const gorulen = new Set(mevcut.flatMap((f) => [f.url.toLowerCase().replace(/\/+$/, ""), f.baslik.toLocaleLowerCase("tr")]));
  const simdi = new Date().toISOString();
  const yeni: IlhamFikir[] = [];
  for (const h of ham) {
    if (!h || typeof h !== "object") continue;
    const o = h as Record<string, unknown>;
    const url = metin(o.url, 500);
    const baslik = metin(o.baslik, 140);
    if (!/^https?:\/\/\S+$/i.test(url) || !baslik) continue;
    const anahtarUrl = url.toLowerCase().replace(/\/+$/, "");
    if (gorulen.has(anahtarUrl) || gorulen.has(baslik.toLocaleLowerCase("tr"))) continue;
    gorulen.add(anahtarUrl);
    const kat = String(o.kategori ?? "").toLowerCase() as IlhamKategori;
    yeni.push({
      id: `${Date.now().toString(36)}-${yeni.length}`,
      tarih: simdi,
      baslik,
      kategori: KATEGORI.includes(kat) ? kat : "dunya",
      url,
      ne_yapmislar: metin(o.ne_yapmislar, 900),
      bize_fikir: metin(o.bize_fikir, 1200),
      fayda: sinirla(o.fayda),
      zorluk: sinirla(o.zorluk),
      etiketler: Array.isArray(o.etiketler) ? o.etiketler.map((e) => metin(e, 30)).filter(Boolean).slice(0, 6) : [],
      nasil: Array.isArray(o.nasil) ? o.nasil.map((e) => metin(e, 240)).filter(Boolean).slice(0, 6) : [],
      sure: metin(o.sure, 30) || undefined,
      etki: metin(o.etki, 80) || undefined,
      nasil_yapilmis: metin(o.nasil_yapilmis, 900) || undefined,
      sektor: metin(o.sektor, 60) || undefined,
      firsat: metin(o.firsat, 40) || undefined,
      paylasim: /^https:\/\/(www\.)?(threads\.(com|net)|x\.com|twitter\.com)\//i.test(metin(o.paylasim, 300)) ? metin(o.paylasim, 300) : undefined,
      gorsel: /^https:\/\/\S+$/i.test(metin(o.gorsel, 500)) ? metin(o.gorsel, 500) : undefined,
      konu: tur.konu || undefined,
      projeler: (() => {
        const l = Array.isArray(o.projeler) ? o.projeler.map((e) => metin(e, 20).toLowerCase()).filter((e) => projeAnahtar.has(e)) : [];
        return l.length ? [...new Set(l)].slice(0, 4) : ["genel"];
      })(),
    });
  }
  await jsonYaz(DOSYA(), [...yeni, ...mevcut].slice(0, AZAMI));
  const turlar = await ilhamTurlari();
  await jsonYaz(TURLAR(), [{ ...tur, adet: yeni.length }, ...turlar].slice(0, 200));
  return yeni.length;
}

export async function ilhamTurHatasi(tur: Omit<IlhamTur, "adet">) {
  const turlar = await ilhamTurlari();
  await jsonYaz(TURLAR(), [{ ...tur, adet: 0 }, ...turlar].slice(0, 200));
}

/** Fikrin projeleri (eski kayıtlar yalnız nakliye içindi). */
export const fikirProjeleri = (f: IlhamFikir) => (f.projeler?.length ? f.projeler : ["yukavci"]);

/** Fikre oy ver (aynı oya tekrar basmak oyu kaldırır). */
export async function ilhamOyla(id: string, oy: IlhamOy): Promise<IlhamOy | null> {
  const l = await ilhamFikirleri();
  const f = l.find((x) => x.id === id);
  if (!f) return null;
  f.oy = f.oy === oy ? undefined : oy;
  await jsonYaz(DOSYA(), l);
  return f.oy ?? null;
}

/** "Peri'ye sor" kuyruğu: panelden yazılan konular dosyada bekler, cron sırayla araştırır. */
const ISTEKLER = () => path.join(ILHAM_DIR, "istekler.json");
export type IlhamIstek = { id: string; konu: string; tarih: string; durum: "bekliyor" | "calisiyor" | "bitti" | "hata"; adet?: number; tur?: "konu" | "proje"; slug?: string };

/** Hazırlanmış proje dosyaları (hafiza/proje-dosyalari/<slug>/DOSYA.md). */
export function projeDosyalari(): { slug: string; baslik: string; tarih: string }[] {
  const kok = path.join(ILHAM_DIR, "hafiza", "proje-dosyalari");
  try {
    return readdirSync(kok)
      .filter((d) => existsSync(path.join(kok, d, "DOSYA.md")))
      .map((d) => {
        const md = readFileSync(path.join(kok, d, "DOSYA.md"), "utf8");
        return { slug: d, baslik: md.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? d, tarih: statSync(path.join(kok, d, "DOSYA.md")).mtime.toISOString() };
      })
      .sort((a, b) => b.tarih.localeCompare(a.tarih));
  } catch {
    return [];
  }
}

export function projeDosyasiOku(slug: string): string | null {
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) return null;
  try {
    return readFileSync(path.join(ILHAM_DIR, "hafiza", "proje-dosyalari", slug, "DOSYA.md"), "utf8");
  } catch {
    return null;
  }
}
export const ilhamIstekleri = () => jsonOku<IlhamIstek[]>(ISTEKLER(), []);
export async function ilhamIstekYaz(l: IlhamIstek[]) {
  await jsonYaz(ISTEKLER(), l.slice(0, 50));
}

/* ---------------- İlham Perisi'nin KENDİ bildirimleri (Nakliye'den ayrı) ---------------- */

const ABONELER = () => path.join(ILHAM_DIR, "abonelikler.json");
export type PeriAbone = { endpoint: string; keys: { p256dh: string; auth: string }; cihaz?: string; tarih: string };
export const periAboneleri = () => jsonOku<PeriAbone[]>(ABONELER(), []);

export async function periAboneEkle(a: Omit<PeriAbone, "tarih">) {
  const l = (await periAboneleri()).filter((x) => x.endpoint !== a.endpoint);
  l.unshift({ ...a, tarih: new Date().toISOString() });
  await jsonYaz(ABONELER(), l.slice(0, 30));
}

export async function periAboneSil(endpoint: string) {
  await jsonYaz(ABONELER(), (await periAboneleri()).filter((x) => x.endpoint !== endpoint));
}

/** Peri'yi ana ekrana ekleyip bildirimi açan cihazlara gönder. Gönderilen cihaz sayısını döndürür. */
export async function periBildir(icerik: { baslik: string; metin: string; url?: string }): Promise<number> {
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return 0;
  const webpush = (await import("web-push")).default;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:bildirim@nakliyedefteri.app", pub, priv);
  const l = await periAboneleri();
  const govde = JSON.stringify({ baslik: icerik.baslik, metin: icerik.metin, url: icerik.url ?? "/peri" });
  const olu: string[] = [];
  let n = 0;
  await Promise.all(
    l.map(async (a) => {
      try {
        await webpush.sendNotification({ endpoint: a.endpoint, keys: a.keys }, govde);
        n += 1;
      } catch (e) {
        const kod = (e as { statusCode?: number })?.statusCode;
        if (kod === 404 || kod === 410) olu.push(a.endpoint);
      }
    })
  );
  if (olu.length) await jsonYaz(ABONELER(), l.filter((a) => !olu.includes(a.endpoint)));
  return n;
}

/** Pazar raporları ("Haftanın efsaneleri"), en yeni önce. */
export const ilhamHaftalik = () => jsonOku<{ tarih: string; metin: string }[]>(path.join(ILHAM_DIR, "haftalik.json"), []);

/**
 * Görseli olmayan son fikirlere kaynağın tanıtım görselini (og:image / twitter:image) bul.
 * GitHub depolarında opengraph görseli her zaman vardır. Tur sonunda çağrılır.
 */
export async function ilhamGorselleriTamamla(azami = 30): Promise<number> {
  const l = await ilhamFikirleri();
  let n = 0;
  for (const f of l.slice(0, azami)) {
    if (f.gorsel) continue;
    try {
      const gh = f.url.match(/^https:\/\/github\.com\/([^/]+\/[^/#?]+)/);
      if (gh) {
        f.gorsel = `https://opengraph.githubassets.com/1/${gh[1]}`;
        n += 1;
        continue;
      }
      const r = await fetch(f.url, { headers: { "User-Agent": "Mozilla/5.0 (ilham-perisi)" }, signal: AbortSignal.timeout(8000), redirect: "follow" });
      if (!r.ok) continue;
      const h = (await r.text()).slice(0, 200_000);
      const m =
        h.match(/<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i) ??
        h.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ??
        h.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);
      const adres = m?.[1] ? new URL(m[1].replace(/&amp;/g, "&"), f.url).href : null;
      if (adres && adres.startsWith("https://")) {
        f.gorsel = adres;
        n += 1;
      }
    } catch {
      /* geç */
    }
  }
  if (n) await jsonYaz(DOSYA(), l);
  return n;
}
