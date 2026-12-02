/**
 * İlham ekibi: sunucuda Claude Code (aylık üyelik anahtarıyla) 4 saatte bir dünyayı tarar,
 * bulduğu fikirleri ILHAM_DIR/fikirler.json'a yazar. Panel "İlham" sayfası buradan okur.
 * Veritabanı kullanılmaz (şema değişikliği yok); dosya sunucuda kalır.
 */
import { promises as fs, readFileSync } from "fs";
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
export type IlhamIstek = { id: string; konu: string; tarih: string; durum: "bekliyor" | "calisiyor" | "bitti" | "hata"; adet?: number };
export const ilhamIstekleri = () => jsonOku<IlhamIstek[]>(ISTEKLER(), []);
export async function ilhamIstekYaz(l: IlhamIstek[]) {
  await jsonYaz(ISTEKLER(), l.slice(0, 50));
}
