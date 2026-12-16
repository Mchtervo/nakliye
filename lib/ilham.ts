/**
 * İlham ekibi: sunucuda Claude Code (aylık üyelik anahtarıyla) 4 saatte bir dünyayı tarar,
 * bulduğu fikirleri ILHAM_DIR/arsiv/<ay>.json'a yazar (kalıcı; hiçbir fikir silinmez). Panel "İlham" sayfası buradan okur.
 * Veritabanı kullanılmaz (şema değişikliği yok); dosya sunucuda kalır.
 */
import { promises as fs, existsSync, readdirSync, readFileSync, statSync } from "fs";
import path from "path";
import { TEMA_KODLARI, norm, temaBul } from "@/lib/ilhamTema";

export const ILHAM_DIR = process.env.ILHAM_DIR || "/home/yukavci/ilham";
const DOSYA = () => path.join(ILHAM_DIR, "fikirler.json");
const TURLAR = () => path.join(ILHAM_DIR, "turlar.json");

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
  /** Eskidi: sayfalardan gizlenir, arşivde kalır, aramada çıkar (gece ayıklayıcı işaretler; durum.json'da) */
  eskidi?: IlhamEskidi;
  /** "Peri'ye sor" ile gelen özel araştırmanın konusu */
  konu?: string;
  /** Ana konu (lib/ilhamTema TEMALAR) */
  tema?: string;
  /** Kaynak parayla satılan hazır ürünse true */
  parali?: boolean;
  /** Paralı ürünün aynısını kendimiz nasıl yaparız (açık kaynak + API + süre) */
  kendimiz_yapariz?: string;
  /** Para / fırsat: paylaşımdaki gelir ya da müşteri iddiası ("ayda $4k MRR") */
  gelir_iddiasi?: string;
  /** Gelir iddiasının kanıt linki; yoksa iddia "doğrulanmamış" sayılır */
  gelir_kanit?: string;
  /** Tahmini kurulum + aylık maliyet (firsat fikirleri) */
  maliyet?: string;
};

/** Sünnet / ibadet içerikli fikir mi? (bunlar "yeniurun"a değil "sunnet" projesine gider) */
const SUNNET_DESEN = /s[üu]nnet|sunnah|ibadet|namaz|hadis(?!e)|hadith|zikir|zikr|dhikr|tesbih|tasbih|kur['’]an|quran|qur'an|ramazan|ramadan|islami|islamic|muslim|müslüman|salah\b|dua ezber|adhan|ezan vakt/i;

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

export const ilhamTurlari = () => jsonOku<IlhamTur[]>(TURLAR(), []);

/* ---------------- KALICI HAFIZA: hiçbir fikir silinmez ----------------
 * Fikirler ILHAM_DIR/arsiv/YYYY-MM.json dosyalarında (ay ay) sonsuza kadar durur.
 * Patronun oyları ayrı dosyada (durum.json): cron fikir yazarken oy kaybolmaz.
 * Eski tek dosya (fikirler.json) ilk açılışta arşive taşınır (fikirler.json.eski olarak kalır).
 */
const ARSIV = () => path.join(ILHAM_DIR, "arsiv");
const DURUM = () => path.join(ILHAM_DIR, "durum.json");
const ayDosyasi = (ay: string) => path.join(ARSIV(), `${ay}.json`);
const ayOf = (iso: string) => (/^\d{4}-\d{2}/.test(iso) ? iso.slice(0, 7) : new Date().toISOString().slice(0, 7));
export type IlhamEskidi = { t: string; neden: string; yerine?: string };
type Durum = Record<string, { oy?: IlhamOy; eskidi?: IlhamEskidi }>;

async function arsivGoc() {
  if (existsSync(ARSIV())) return;
  const eski = await jsonOku<IlhamFikir[]>(DOSYA(), []);
  const gecici = `${ARSIV()}.tmp-${process.pid}`;
  await fs.mkdir(gecici, { recursive: true });
  const aylar = new Map<string, IlhamFikir[]>();
  for (const f of eski) aylar.set(ayOf(f.tarih), [...(aylar.get(ayOf(f.tarih)) ?? []), f]);
  for (const [ay, l] of aylar) await fs.writeFile(path.join(gecici, `${ay}.json`), JSON.stringify(l, null, 1), "utf8");
  const durum: Durum = {};
  for (const f of eski) if (f.oy) durum[f.id] = { oy: f.oy };
  try {
    await fs.rename(gecici, ARSIV());
  } catch {
    await fs.rm(gecici, { recursive: true, force: true }); // başka süreç taşıdı
    return;
  }
  if (Object.keys(durum).length && !existsSync(DURUM())) await jsonYaz(DURUM(), durum);
  if (existsSync(DOSYA())) await fs.rename(DOSYA(), `${DOSYA()}.eski`).catch(() => null);
}

let onbellek: { imza: string; liste: IlhamFikir[] } | null = null;

/** TÜM fikirler (bütün aylar), en yeni önce; oylar ve konular işlenmiş. Dosyalar değişmedikçe bellekten. */
export async function ilhamFikirleri(): Promise<IlhamFikir[]> {
  await arsivGoc();
  const dosyalar = (await fs.readdir(ARSIV()).catch(() => [] as string[])).filter((d) => /^\d{4}-\d{2}\.json$/.test(d)).sort().reverse();
  const yollar = [...dosyalar.map((d) => path.join(ARSIV(), d)), DURUM()];
  const imza = (
    await Promise.all(
      yollar.map(async (p) => {
        try {
          const s = await fs.stat(p);
          return `${p}:${s.mtimeMs}:${s.size}`;
        } catch {
          return `${p}:-`;
        }
      })
    )
  ).join("|");
  if (onbellek?.imza === imza) return onbellek.liste;
  const durum = await jsonOku<Durum>(DURUM(), {});
  const liste = (await Promise.all(dosyalar.map((d) => jsonOku<IlhamFikir[]>(path.join(ARSIV(), d), [])))).flat();
  liste.sort((a, b) => b.tarih.localeCompare(a.tarih));
  for (const f of liste) {
    f.oy = durum[f.id]?.oy;
    f.eskidi = durum[f.id]?.eskidi;
    if (!f.tema || !TEMA_KODLARI.includes(f.tema)) f.tema = temaBul(f);
  }
  onbellek = { imza, liste };
  return liste;
}

/** Var olan fikirlerin alanlarını (görsel vb.) kendi ay dosyalarında günceller. */
async function fikirleriGuncelle(degisen: IlhamFikir[]) {
  const aylar = new Map<string, Map<string, IlhamFikir>>();
  for (const f of degisen) {
    const ay = ayOf(f.tarih);
    if (!aylar.has(ay)) aylar.set(ay, new Map());
    aylar.get(ay)!.set(f.id, f);
  }
  for (const [ay, m] of aylar) {
    const l = await jsonOku<IlhamFikir[]>(ayDosyasi(ay), []);
    await jsonYaz(
      ayDosyasi(ay),
      l.map((x) => {
        const y = m.get(x.id);
        return y ? { ...x, gorsel: y.gorsel, tema: y.tema } : x;
      })
    );
  }
}

/** Tekrar kontrolü için link anahtarı: www / utm / twitter↔x / threads.net↔com farkları yok sayılır. */
export function kanonikLink(url: string, baslik = ""): string {
  try {
    const u = new URL(url.trim());
    const host = u.hostname.toLowerCase().replace(/^www\./, "").replace(/^(mobile\.)?twitter\.com$/, "x.com").replace(/^threads\.net$/, "threads.com");
    let yol = u.pathname.replace(/\/+$/, "");
    // Sürüm notu / haber sayfaları: aynı sayfada her hafta YENİ bir güncelleme olur → başlıkla ayır
    const guncellemeSayfasi = /changelog|release|news|whats-new|updates?$/i.test(yol);
    if (host === "github.com" && !guncellemeSayfasi) {
      const p = yol.split("/").filter(Boolean);
      if (p.length >= 2) yol = `/${p[0]}/${p[1]}`;
    }
    for (const k of [...u.searchParams.keys()]) if (/^(utm_.*|ref|s|t|si|igsh|fbclid)$/i.test(k)) u.searchParams.delete(k);
    const q = u.searchParams.toString();
    return `${host}${yol}${q ? `?${q}` : ""}`.toLowerCase() + (guncellemeSayfasi ? `#${norm(baslik).slice(0, 60)}` : "");
  } catch {
    return url.toLowerCase();
  }
}

/**
 * GitHub deposunu gerçekten kontrol et (yıldız, açılış, son güncelleme). Ağ / sınır sorununda null (fikir yine eklenir).
 * Karar: yok / arşivlenmiş → at; 45 günden eski VE 14 gündür dokunulmamış → "herkesin bildiği eski şey", at.
 */
async function githubDogrula(url: string): Promise<{ durum: "yok" | "eski" | "tamam"; yildiz?: number; olusturma?: string } | null> {
  const m = url.match(/^https:\/\/github\.com\/([^/]+)\/([^/#?]+)/i);
  if (!m || /^(orgs|topics|trending|search|features|collections|sponsors|marketplace)$/i.test(m[1])) return null;
  try {
    const r = await fetch(`https://api.github.com/repos/${m[1]}/${m[2].replace(/\.git$/, "")}`, {
      headers: { "User-Agent": "ilham-perisi", Accept: "application/vnd.github+json", ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) },
      signal: AbortSignal.timeout(8000),
    });
    if (r.status === 404) return { durum: "yok" };
    if (!r.ok) return null;
    const j = (await r.json()) as { archived?: boolean; stargazers_count?: number; created_at?: string; pushed_at?: string };
    if (j.archived) return { durum: "yok" };
    const yas = (Date.now() - new Date(j.created_at ?? 0).getTime()) / 864e5;
    const dokunma = (Date.now() - new Date(j.pushed_at ?? 0).getTime()) / 864e5;
    return { durum: yas > 45 && dokunma > 14 ? "eski" : "tamam", yildiz: j.stargazers_count, olusturma: j.created_at?.slice(0, 10) };
  } catch {
    return null;
  }
}

const BOS_KELIME = new Set("ve ile için bir bu şu da de ki gibi daha çok en olan yapay zeka zekâ ai the and for with a an of to in on using claude yeni new tool araç".split(" "));
/** Benzerlik için anlamlı kelimeler (küçük harf, 3+ harf, bağlaç ve genel kelimeler hariç) */
export function icerikKelimeleri(s: string): Set<string> {
  return new Set(
    s.toLocaleLowerCase("tr-TR").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length >= 3 && !BOS_KELIME.has(w))
  );
}
/** İki kelime kümesinin örtüşmesi: ortak / küçük kümenin boyu (0-1) */
export function benzerlik(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let ortak = 0;
  for (const w of a) if (b.has(w)) ortak += 1;
  return ortak / Math.min(a.size, b.size);
}

const KATEGORI: IlhamKategori[] = ["claude", "github", "x", "dunya"];
const sinirla = (n: unknown) => Math.min(5, Math.max(1, Math.round(Number(n) || 3)));
const metin = (v: unknown, uz: number) => (typeof v === "string" ? v.trim().slice(0, uz) : "");

/** Model çıktısını doğrular; bozuk / linksiz / tekrar eden / eski fikirleri atar. Eklenen sayıyı döndürür. */
export async function ilhamEkle(ham: unknown[], tur: Omit<IlhamTur, "adet">): Promise<number> {
  const projeAnahtar = new Set(ilhamProjeleri().map((p) => p.anahtar));
  const mevcut = await ilhamFikirleri();
  // Bütün arşive karşı (eskiden yalnız son 600'e bakıyordu → silinenler "yeni" diye geri geliyordu)
  const gorulen = new Set(mevcut.flatMap((f) => [kanonikLink(f.url, f.baslik), norm(f.baslik)]));
  const paylasimlar = new Set(mevcut.map((f) => f.paylasim).filter(Boolean).map((p) => kanonikLink(p!)));
  const simdi = new Date().toISOString();
  const yeni: IlhamFikir[] = [];
  let atilan = 0;
  const benzerler = mevcut.slice(-1500).map((f) => icerikKelimeleri(`${f.baslik} ${(f.ne_yapmislar ?? "").slice(0, 300)}`));
  for (const h of ham) {
    if (!h || typeof h !== "object") continue;
    const o = h as Record<string, unknown>;
    const url = metin(o.url, 500);
    const baslik = metin(o.baslik, 140);
    if (!/^https:\/\/\S+$/i.test(url) || !baslik) continue;
    const anahtarUrl = kanonikLink(url, baslik);
    if (gorulen.has(anahtarUrl) || gorulen.has(norm(baslik))) continue;
    // Aynı içerik başka linkle / başka başlıkla gelmesin (aynı araç, aynı yöntem): kelime benzerliği
    const kel = icerikKelimeleri(`${baslik} ${metin(o.ne_yapmislar, 300)}`);
    if (kel.size >= 4 && benzerler.some((b) => benzerlik(kel, b) >= 0.38)) {
      atilan += 1;
      continue;
    }
    // Paralı hazır ürün: yalnız "aynısını kendimiz şöyle yaparız" tarifi varsa kabul
    const parali = o.parali === true || o.parali === "true";
    const kendimiz = metin(o.kendimiz_yapariz, 900);
    if (parali && kendimiz.length < 40) {
      atilan += 1;
      continue;
    }
    let etiketler = Array.isArray(o.etiketler) ? o.etiketler.map((e) => metin(e, 30)).filter(Boolean).slice(0, 6) : [];
    let etki = metin(o.etki, 80) || undefined;
    // GitHub: gerçekten var mı, gerçekten yeni mi? (konu araştırmalarında eski ama işe yarar araç olabilir → atma)
    const d = await githubDogrula(url);
    if (d?.durum === "yok") {
      atilan += 1;
      continue;
    }
    if (d?.durum === "eski" && !tur.konu) {
      atilan += 1;
      continue;
    }
    if (d) {
      const eskiMi = d.olusturma ? (Date.now() - new Date(d.olusturma).getTime()) / 864e5 > 30 : false;
      if (eskiMi || (d.yildiz ?? 0) > 1500) etiketler = etiketler.filter((e) => !/gizli|cevher/i.test(e));
      if (eskiMi && !etiketler.includes("bilinen proje")) etiketler.push("bilinen proje");
      if (d.yildiz !== undefined && !/★/.test(etki ?? "")) etki = `${d.yildiz.toLocaleString("tr-TR")}★${etki ? ` · ${etki}` : ""}`.slice(0, 80);
    }
    let paylasim = /^https:\/\/(www\.)?(threads\.(com|net)|x\.com|twitter\.com)\//i.test(metin(o.paylasim, 300)) ? metin(o.paylasim, 300) : undefined;
    if (paylasim && paylasimlar.has(kanonikLink(paylasim))) paylasim = undefined; // aynı paylaşım 4 fikre kaynak olmasın
    if (paylasim) paylasimlar.add(kanonikLink(paylasim));
    gorulen.add(anahtarUrl);
    gorulen.add(norm(baslik));
    benzerler.push(kel);
    const kat = String(o.kategori ?? "").toLowerCase() as IlhamKategori;
    const f: IlhamFikir = {
      id: `${Date.now().toString(36)}-${yeni.length}`,
      tarih: simdi,
      baslik,
      kategori: KATEGORI.includes(kat) ? kat : "dunya",
      url,
      ne_yapmislar: metin(o.ne_yapmislar, 900),
      bize_fikir: metin(o.bize_fikir, 1200),
      fayda: sinirla(o.fayda),
      zorluk: sinirla(o.zorluk),
      etiketler,
      nasil: Array.isArray(o.nasil) ? o.nasil.map((e) => metin(e, 240)).filter(Boolean).slice(0, 6) : [],
      sure: metin(o.sure, 30) || undefined,
      etki,
      nasil_yapilmis: metin(o.nasil_yapilmis, 900) || undefined,
      sektor: metin(o.sektor, 60) || undefined,
      firsat: metin(o.firsat, 40) || undefined,
      paylasim,
      gorsel: /^https:\/\/\S+$/i.test(metin(o.gorsel, 500)) ? metin(o.gorsel, 500) : undefined,
      konu: tur.konu || undefined,
      parali: parali || undefined,
      kendimiz_yapariz: kendimiz || undefined,
      projeler: (() => {
        let l = Array.isArray(o.projeler) ? o.projeler.map((e) => metin(e, 20).toLowerCase()).filter((e) => projeAnahtar.has(e)) : [];
        // Sünnet ayrımı: sünnet takip konusu ya da sünnet / ibadet içerikli fikir "yeniurun" / "genel"e değil "sunnet"e
        if (projeAnahtar.has("sunnet")) {
          const sunnetKonu = /s[üu]nnet/i.test(tur.konu ?? "");
          const sunnetMetin = SUNNET_DESEN.test(`${baslik} ${metin(o.ne_yapmislar, 900)}`);
          if (sunnetKonu || (sunnetMetin && (l.includes("yeniurun") || l.includes("genel") || !l.length))) {
            l = ["sunnet", ...l.filter((e) => e !== "yeniurun" && e !== "genel" && e !== "sunnet")];
          }
        }
        return l.length ? [...new Set(l)].slice(0, 4) : ["genel"];
      })(),
    };
    // Para / fırsat: gelir iddiası + kanıt linki (yoksa "doğrulanmamış iddia")
    const gelir = metin(o.gelir_iddiasi, 160);
    const kanit = metin(o.gelir_kanit, 500);
    if (gelir) {
      f.gelir_iddiasi = gelir;
      if (/^https:\/\/\S+$/i.test(kanit)) f.gelir_kanit = kanit;
      else if (!/doğrulanmamış/i.test(gelir)) f.gelir_iddiasi = `${gelir} (doğrulanmamış iddia)`.slice(0, 180);
    }
    const maliyet = metin(o.maliyet, 200);
    if (maliyet) f.maliyet = maliyet;
    const t = metin(o.tema, 30).toLowerCase();
    f.tema = TEMA_KODLARI.includes(t) && t !== "diger" ? t : temaBul(f);
    yeni.push(f);
  }
  if (yeni.length) {
    const ay = ayOf(simdi);
    const l = await jsonOku<IlhamFikir[]>(ayDosyasi(ay), []);
    await jsonYaz(ayDosyasi(ay), [...yeni, ...l]);
  }
  if (atilan) console.log(`İlham: ${atilan} fikir atıldı (GitHub'da yok / eski ya da kendimiz yapamayacağımız paralı ürün)`);
  const turlar = await ilhamTurlari();
  await jsonYaz(TURLAR(), [{ ...tur, adet: yeni.length }, ...turlar].slice(0, 500));
  return yeni.length;
}

export async function ilhamTurHatasi(tur: Omit<IlhamTur, "adet">) {
  const turlar = await ilhamTurlari();
  await jsonYaz(TURLAR(), [{ ...tur, adet: 0 }, ...turlar].slice(0, 500));
}

/** Fikrin projeleri (eski kayıtlar yalnız nakliye içindi). */
export const fikirProjeleri = (f: IlhamFikir) => (f.projeler?.length ? f.projeler : ["yukavci"]);

/** Fikre oy ver (aynı oya tekrar basmak oyu kaldırır). Oylar ayrı dosyada → cron yazarken kaybolmaz. */
export async function ilhamOyla(id: string, oy: IlhamOy): Promise<IlhamOy | null> {
  if (!(await ilhamFikirleri()).some((x) => x.id === id)) return null;
  const durum = await jsonOku<Durum>(DURUM(), {});
  const yeni = durum[id]?.oy === oy ? undefined : oy;
  const d = { ...durum[id], oy: yeni };
  // Patron "yap" / "beğen" dediyse artık eski sayılmaz
  if (yeni === "yap" || yeni === "begen") delete d.eskidi;
  if (!d.oy) delete d.oy;
  if (Object.keys(d).length) durum[id] = d;
  else delete durum[id];
  await jsonYaz(DURUM(), durum);
  return yeni ?? null;
}

/** Gece ayıklayıcısı: fikirleri "eskidi" diye işaretler (silmez). Patronun yap/beğen dediklerine dokunmaz. */
export async function ilhamEskit(l: { id: string; neden: string; yerine?: string }[]): Promise<number> {
  if (!l.length) return 0;
  const durum = await jsonOku<Durum>(DURUM(), {});
  const t = new Date().toISOString();
  let n = 0;
  for (const x of l) {
    const d = durum[x.id] ?? {};
    if (d.oy === "yap" || d.oy === "begen" || d.eskidi) continue;
    durum[x.id] = { ...d, eskidi: { t, neden: x.neden.slice(0, 200), ...(x.yerine ? { yerine: x.yerine } : {}) } };
    n++;
  }
  if (n) await jsonYaz(DURUM(), durum);
  return n;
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
  const degisen: IlhamFikir[] = [];
  for (const f of l.slice(0, azami)) {
    if (f.gorsel) continue;
    try {
      const gh = f.url.match(/^https:\/\/github\.com\/([^/]+\/[^/#?]+)/);
      if (gh) {
        f.gorsel = `https://opengraph.githubassets.com/1/${gh[1]}`;
        degisen.push(f);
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
        degisen.push(f);
        n += 1;
      }
    } catch {
      /* geç */
    }
  }
  if (degisen.length) await fikirleriGuncelle(degisen);
  return n;
}
