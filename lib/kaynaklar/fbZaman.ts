/**
 * Facebook gönderisinin GERÇEK paylaşım saati.
 *
 * Kartın üstündeki "5 dk / 2 g" yazısı artık okunamıyor (22.12: 262 grup okumasının hiçbirinde okunamadı);
 * okuduğumuz an paylaşım anı sayılınca 2 günlük ilan panele "şimdi" diye düşüyordu. Saat, sayfayla zaten
 * gelen veride (graphql yanıtı + sayfa içi JSON) `creation_time` olarak duruyor: ek istek yok.
 */

/** Facebook gönderisi en çok bu kadar eskiyse alınır (panel süresiyle aynı: 4 saat). */
export const FB_EN_ESKI_MS = 4 * 3600e3;
/** Sayfadaki kartların en az bu kadarının saati okunuyorsa okuma sağlam sayılır. */
const SAGLAM_ORAN = 0.5;

export type FbHikaye = { zamanMs: number; metin: string; gorseller: string[] };
export type FbZamanliGonderi = { tazeMi?: boolean; bayatMi?: boolean; zamanMs?: number | null };

const sade = (s: string) => s.toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]+/gu, "");
const gorselYolu = (u: string) => (u.split("?")[0] ?? "").split("/").pop() ?? "";

function altAgac(kok: unknown): { zaman: number; metin: string; gorseller: string[] } {
  let zaman = 0;
  let metin = "";
  const gorseller = new Set<string>();
  const gez = (n: unknown, d: number): void => {
    if (!n || typeof n !== "object" || d > 60) return;
    const o = n as Record<string, unknown>;
    // Paylaşılan (iç) gönderi dıştakinden hep eskidir: en yeni saat dış gönderinindir
    if (typeof o.creation_time === "number" && o.creation_time > zaman) zaman = o.creation_time;
    const m = (o.message as { text?: unknown } | null | undefined)?.text;
    if (!metin && typeof m === "string") metin = m;
    if (typeof o.uri === "string" && /fbcdn\.net/.test(o.uri)) gorseller.add(gorselYolu(o.uri));
    for (const v of Object.values(o)) gez(v, d + 1);
  };
  gez(kok, 0);
  return { zaman, metin, gorseller: [...gorseller] };
}

/** Ham yanıttan (satır satır JSON) gönderileri saatleriyle çıkarır. Bozuk satır atlanır. */
export function fbHikayeleriTopla(ham: string): FbHikaye[] {
  const sonuc: FbHikaye[] = [];
  const gez = (n: unknown, d: number): void => {
    if (!n || typeof n !== "object" || d > 60) return;
    const o = n as Record<string, unknown>;
    if (typeof o.post_id === "string" && o.comet_sections) {
      const a = altAgac(o);
      if (a.zaman > 0) sonuc.push({ zamanMs: a.zaman * 1000, metin: sade(a.metin), gorseller: a.gorseller });
      return;
    }
    for (const v of Object.values(o)) gez(v, d + 1);
  };
  for (const satir of ham.split("\n")) {
    if (!satir.includes("creation_time")) continue;
    try {
      gez(JSON.parse(satir.replace(/^for \(;;\);/, "")), 0);
    } catch {
      /* yarım satır */
    }
  }
  return sonuc;
}

/**
 * Kartın paylaşım saati. Aynı başlıkla başlayan listeler karışmasın diye EN UZUN ortak metin kazanır;
 * birebir aynı metin iki kez atılmışsa yenisi (yeniden paylaşım). Metni olmayan kart fotoğrafından bulunur.
 */
export function fbKartZamani(hikayeler: Iterable<FbHikaye>, metin: string, gorseller: string[] = []): number | null {
  const kart = sade(metin);
  const fotolar = new Set(gorseller.map(gorselYolu).filter(Boolean));
  let enIyi: { puan: number; zamanMs: number } | null = null;
  for (const h of hikayeler) {
    let puan = 0;
    if (h.metin.length >= 12) {
      const yer = kart.indexOf(h.metin.slice(0, 40));
      if (yer >= 0) while (puan < h.metin.length && kart[yer + puan] === h.metin[puan]) puan += 1;
    }
    if (h.gorseller.some((g) => fotolar.has(g))) puan += 1000;
    if (puan === 0) continue;
    if (!enIyi || puan > enIyi.puan || (puan === enIyi.puan && h.zamanMs > enIyi.zamanMs)) enIyi = { puan, zamanMs: h.zamanMs };
  }
  return enIyi?.zamanMs ?? null;
}

/**
 * Kuyruğa girecek gönderiler: yalnız son 4 saatte paylaşılanlar.
 * Sayfada saat okuma sağlamken saati bulunamayan tek tük kart "belirsiz" döner (görüldü işaretlenmez,
 * sonraki okumada yeniden denenir). Okuma toptan bozuksa eski davranış: ilk okumada alma, sonra al.
 */
export function fbAdaylariAyir<T extends FbZamanliGonderi>(
  sayfadakiler: FbZamanliGonderi[],
  gorulmemis: T[],
  ilkKez: boolean
): { aday: T[]; belirsiz: T[] } {
  const okunan = sayfadakiler.filter((g) => g.zamanMs != null).length;
  const saglam = sayfadakiler.length > 0 && okunan / sayfadakiler.length >= SAGLAM_ORAN;
  if (saglam) {
    return {
      aday: gorulmemis.filter((g) => g.zamanMs != null && !g.bayatMi),
      belirsiz: gorulmemis.filter((g) => g.zamanMs == null && !g.bayatMi),
    };
  }
  return { aday: gorulmemis.filter((g) => (ilkKez ? g.tazeMi : !g.bayatMi)), belirsiz: [] };
}
