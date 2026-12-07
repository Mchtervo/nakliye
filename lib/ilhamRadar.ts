/**
 * Peri "Gelişim Radarı" eklentisi: bir projemiz (ör. Mertcan Filo) için rakipler, panel / site özellikleri,
 * yapay zekâ otomasyonları, görsel işler, müşteri şikâyetleri ve kanıtlı büyüme taktikleri sürekli araştırılır;
 * her bulgu "bizde yok / zayıf / var" diye bizimkiyle karşılaştırılır.
 *
 * Ayar: deploy/ilham/radar.json (proje → bizde olanlar, rakipler, alanlar)
 * Veri: ILHAM_DIR/radar/<proje>.json (maddeler + turlar), <proje>-durum.json (patronun kararları),
 *       kuyruk.json ("Şimdi tara" istekleri). Rapor: hafiza/radar/<proje>/<tarih>-<alan>.md
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "fs";
import path from "path";
import { ILHAM_DIR } from "@/lib/ilham";

export type RadarAlan = { kod: string; ad: string; ikon: string; gorev: string };
export type RadarProje = {
  ad: string;
  site: string;
  is: string;
  bizde: Record<string, string[]>;
  rakipler: Record<string, string[]>;
  alanlar: RadarAlan[];
};

export type RadarBizde = "yok" | "zayif" | "var";
export type RadarKarar = "yap" | "var" | "gerekyok";

export type RadarMadde = {
  id: string;
  tarih: string;
  alan: string;
  baslik: string;
  /** Kim yapmış: rakip / firma / kişi */
  kim: string;
  url: string;
  /** Ne yapmışlar (somut) */
  ne: string;
  /** Kanıt: rakam, süre, izlenme, yorum sayısı… (yoksa boş) */
  kanit: string;
  bizde: RadarBizde;
  /** Bizde ne yapalım (somut) */
  oneri: string;
  /** site | panel | asistan | reklam | gorsel | satis | operasyon */
  nereye: string;
  nasil: string[];
  sure: string;
  maliyet: string;
  fayda: number;
  zorluk: number;
  ses_getirir: boolean;
  gorsel?: string;
};

export type RadarTur = { tarih: string; alan: string; ozet: string; adet: number; sureSn: number; hata?: string };
export type RadarVeri = { maddeler: RadarMadde[]; turlar: RadarTur[] };
export type RadarKuyruk = { proje: string; alan: string; tarih: string }[];

export const RADAR_DIR = () => path.join(ILHAM_DIR, "radar");
const veriYolu = (proje: string) => path.join(RADAR_DIR(), `${proje}.json`);
const durumYolu = (proje: string) => path.join(RADAR_DIR(), `${proje}-durum.json`);
export const KUYRUK = () => path.join(RADAR_DIR(), "kuyruk.json");

function oku<T>(dosya: string, bos: T): T {
  try {
    return JSON.parse(readFileSync(dosya, "utf8")) as T;
  } catch {
    return bos;
  }
}

/** Yarım dosya kalmasın: geçici dosyaya yaz, sonra yerine taşı. */
function yaz(dosya: string, veri: unknown) {
  mkdirSync(path.dirname(dosya), { recursive: true });
  const gecici = `${dosya}.tmp-${process.pid}`;
  writeFileSync(gecici, JSON.stringify(veri, null, 1), "utf8");
  renameSync(gecici, dosya);
}

export function radarAyar(): Record<string, RadarProje> {
  return oku<Record<string, RadarProje>>(path.join(process.cwd(), "deploy/ilham/radar.json"), {});
}

export const radarVeri = (proje: string): RadarVeri => {
  const v = oku<Partial<RadarVeri>>(veriYolu(proje), {});
  return { maddeler: Array.isArray(v.maddeler) ? v.maddeler : [], turlar: Array.isArray(v.turlar) ? v.turlar : [] };
};
export const radarVeriYaz = (proje: string, v: RadarVeri) => yaz(veriYolu(proje), v);

export const radarDurum = (proje: string) => oku<Record<string, RadarKarar>>(durumYolu(proje), {});
export function radarKararVer(proje: string, id: string, karar: RadarKarar): RadarKarar | null {
  const d = radarDurum(proje);
  const yeni = d[id] === karar ? null : karar; // aynı tuşa tekrar basmak geri alır
  if (yeni) d[id] = yeni;
  else delete d[id];
  yaz(durumYolu(proje), d);
  return yeni;
}

export const radarKuyruk = () => oku<RadarKuyruk>(KUYRUK(), []);
export const radarKuyrukYaz = (l: RadarKuyruk) => yaz(KUYRUK(), l);

/** Sıradaki alan: hiç taranmamış ya da en uzun süredir taranmamış olan. */
export function siradakiAlan(p: RadarProje, v: RadarVeri): RadarAlan | null {
  const son = new Map<string, string>();
  for (const t of v.turlar) if (!t.hata && !son.has(t.alan)) son.set(t.alan, t.tarih);
  return [...p.alanlar].sort((a, b) => (son.get(a.kod) ?? "").localeCompare(son.get(b.kod) ?? ""))[0] ?? null;
}

export const BIZDE_YAZI: Record<RadarBizde, string> = { yok: "Bizde yok", zayif: "Bizde zayıf", var: "Bizde var" };
export const NEREYE_YAZI: Record<string, string> = {
  site: "Site",
  panel: "Panel",
  asistan: "Asistan",
  reklam: "Reklam",
  gorsel: "Görsel",
  satis: "Satış",
  operasyon: "Operasyon",
};
