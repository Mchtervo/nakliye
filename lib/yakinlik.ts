/**
 * Yük Bul "yakın çevre": seçilen ilin merkezinden ~55 km içindeki yükleme
 * noktaları. YALNIZ GÖRÜNTÜ içindir (ilan toplama, AI, bildirim ve koridor
 * kurallarına dokunmaz).
 *
 * Mesafe kuş uçuşudur. Yükleme noktası ilçe tablosundan tanınırsa ilçe
 * merkezine göre, ilanda yalnız il adı yazıyorsa il merkezine göre hesaplanır;
 * ikisi de değilse "belirsiz" sayılır ve kesin "55 km içinde" denmez.
 * İlçe koordinatları yaklaşıktır (ilçe merkezi, ±3–5 km).
 */
import { haversineKm, ilKoordinati } from "@/lib/ilMesafe";
import { ILLER, ilBul, sadelestir } from "@/lib/iller";

export const YAKIN_CEVRE_KM = 55;

/** [ad, il, enlem, boylam] — koridordaki başlıca yükleme ilçe / OSB'leri */
const ILCELER: [string, string, number, number][] = [
  ["Sincan", "Ankara", 39.97, 32.58], ["Etimesgut", "Ankara", 39.95, 32.67], ["Polatlı", "Ankara", 39.58, 32.15],
  ["Temelli", "Ankara", 39.73, 32.37], ["Kahramankazan", "Ankara", 40.21, 32.68], ["Kazan", "Ankara", 40.21, 32.68],
  ["Gölbaşı", "Ankara", 39.79, 32.81], ["Elmadağ", "Ankara", 39.92, 33.23], ["Çubuk", "Ankara", 40.24, 33.03],
  ["Akyurt", "Ankara", 40.13, 33.09], ["Ostim", "Ankara", 39.97, 32.75], ["İvedik", "Ankara", 39.98, 32.76],
  ["Şaşmaz", "Ankara", 39.93, 32.69], ["Beypazarı", "Ankara", 40.17, 31.92], ["Ayaş", "Ankara", 40.02, 32.34],
  ["Haymana", "Ankara", 39.43, 32.5], ["Kalecik", "Ankara", 40.1, 33.41], ["Şereflikoçhisar", "Ankara", 38.94, 33.54],
  ["Nallıhan", "Ankara", 40.19, 31.35], ["Kızılcahamam", "Ankara", 40.47, 32.65],
  ["Gerede", "Bolu", 40.8, 32.2], ["Mengen", "Bolu", 40.94, 32.07], ["Mudurnu", "Bolu", 40.47, 31.21],
  ["Göynük", "Bolu", 40.4, 30.79], ["Yeniçağa", "Bolu", 40.77, 32.03], ["Dörtdivan", "Bolu", 40.72, 32.06], ["Seben", "Bolu", 40.41, 31.57],
  ["Akçakoca", "Düzce", 41.09, 31.12], ["Kaynaşlı", "Düzce", 40.78, 31.32], ["Cumayeri", "Düzce", 40.87, 30.95], ["Gölyaka", "Düzce", 40.78, 30.99],
  ["Gebze", "Kocaeli", 40.8, 29.43], ["Dilovası", "Kocaeli", 40.78, 29.54], ["Çayırova", "Kocaeli", 40.82, 29.37],
  ["Darıca", "Kocaeli", 40.77, 29.4], ["Körfez", "Kocaeli", 40.77, 29.74], ["Derince", "Kocaeli", 40.76, 29.83],
  ["İzmit", "Kocaeli", 40.77, 29.92], ["Kartepe", "Kocaeli", 40.75, 30.03], ["Gölcük", "Kocaeli", 40.72, 29.82],
  ["Başiskele", "Kocaeli", 40.72, 29.93], ["Kandıra", "Kocaeli", 41.07, 30.15], ["Karamürsel", "Kocaeli", 40.69, 29.62],
  ["Adapazarı", "Sakarya", 40.78, 30.4], ["Hendek", "Sakarya", 40.8, 30.75], ["Akyazı", "Sakarya", 40.69, 30.62],
  ["Arifiye", "Sakarya", 40.71, 30.36], ["Sapanca", "Sakarya", 40.69, 30.27], ["Pamukova", "Sakarya", 40.51, 30.17],
  ["Karasu", "Sakarya", 41.1, 30.69], ["Geyve", "Sakarya", 40.51, 30.29],
  ["Keskin", "Kırıkkale", 39.67, 33.61], ["Yahşihan", "Kırıkkale", 39.85, 33.45],
  ["Tuzla", "İstanbul", 40.82, 29.3], ["Pendik", "İstanbul", 40.88, 29.25], ["Kartal", "İstanbul", 40.89, 29.19],
  ["Ümraniye", "İstanbul", 41.02, 29.12], ["Sancaktepe", "İstanbul", 40.99, 29.23], ["Sultanbeyli", "İstanbul", 40.96, 29.27],
  ["Nilüfer", "Bursa", 40.21, 28.98], ["Osmangazi", "Bursa", 40.19, 29.06], ["Gemlik", "Bursa", 40.43, 29.15],
  ["İnegöl", "Bursa", 40.08, 29.51], ["Mustafakemalpaşa", "Bursa", 40.04, 28.41], ["Orhangazi", "Bursa", 40.49, 29.31],
  ["Kestel", "Bursa", 40.2, 29.21], ["Yenişehir", "Bursa", 40.26, 29.65],
  ["Bozüyük", "Bilecik", 39.91, 30.04], ["Osmaneli", "Bilecik", 40.36, 30.01], ["Söğüt", "Bilecik", 40.02, 30.18],
  ["İnönü", "Eskişehir", 39.82, 30.15], ["Alpu", "Eskişehir", 39.77, 30.95], ["Sivrihisar", "Eskişehir", 39.45, 31.54],
  ["Ereğli", "Konya", 37.51, 34.05], ["Akşehir", "Konya", 38.36, 31.42], ["Cihanbeyli", "Konya", 38.66, 32.92], ["Kulu", "Konya", 39.09, 33.08],
  ["Develi", "Kayseri", 38.39, 35.49], ["Talas", "Kayseri", 38.69, 35.55], ["İncesu", "Kayseri", 38.62, 35.18],
  ["Tavşanlı", "Kütahya", 39.54, 29.49],
  // 23.12: sefer boşaltma yerleri (Karabük → Tosya) il merkezinden ölçülünce çevresi boş kalıyordu
  ["Tosya", "Kastamonu", 41.02, 34.04], ["Taşköprü", "Kastamonu", 41.51, 34.21], ["İnebolu", "Kastamonu", 41.97, 33.76],
  ["Cide", "Kastamonu", 41.89, 33.0], ["Daday", "Kastamonu", 41.48, 33.47], ["Devrekani", "Kastamonu", 41.6, 33.84],
  ["Ilgaz", "Çankırı", 40.92, 33.63], ["Kurşunlu", "Çankırı", 40.84, 33.26], ["Çerkeş", "Çankırı", 40.81, 32.89],
  ["Şabanözü", "Çankırı", 40.48, 33.28], ["Yapraklı", "Çankırı", 40.76, 33.78],
  ["Osmancık", "Çorum", 40.97, 34.8], ["İskilip", "Çorum", 40.74, 34.47], ["Kargı", "Çorum", 41.14, 34.49],
  ["Sungurlu", "Çorum", 40.16, 34.37], ["Alaca", "Çorum", 40.17, 34.84], ["Mecitözü", "Çorum", 40.52, 35.3],
  ["Safranbolu", "Karabük", 41.25, 32.69], ["Eskipazar", "Karabük", 40.97, 32.53],
  ["Ereğli", "Zonguldak", 41.28, 31.42], ["Çaycuma", "Zonguldak", 41.43, 32.08], ["Devrek", "Zonguldak", 41.22, 31.96],
  ["Bandırma", "Balıkesir", 40.35, 27.97], ["Gönen", "Balıkesir", 40.1, 27.65], ["Edremit", "Balıkesir", 39.6, 27.02], ["Susurluk", "Balıkesir", 39.91, 28.16],
  ["Aliağa", "İzmir", 38.8, 26.97], ["Kemalpaşa", "İzmir", 38.43, 27.42], ["Torbalı", "İzmir", 38.15, 27.36], ["Menemen", "İzmir", 38.61, 27.07],
  ["Turgutlu", "Manisa", 38.5, 27.7], ["Akhisar", "Manisa", 38.92, 27.84], ["Soma", "Manisa", 39.19, 27.61], ["Salihli", "Manisa", 38.48, 28.14],
  ["Bodrum", "Muğla", 37.03, 27.43], ["Milas", "Muğla", 37.32, 27.78], ["Fethiye", "Muğla", 36.62, 29.12],
  ["Tarsus", "Mersin", 36.92, 34.9], ["Silifke", "Mersin", 36.38, 33.93], ["Ceyhan", "Adana", 37.03, 35.82],
];

const ILCE_DESEN = ILCELER.map(([ad, il, lat, lon]) => ({ ad, il, koord: [lat, lon] as [number, number], desen: new RegExp(`(^|[^a-z])${sadelestir(ad)}([^a-z]|$)`) }));

/** Açık seferin boşaltma yeri çevresi (dönüş araması ile aynı çap; "60 km çevresi"). */
export const SEFER_CEVRE_KM = 65;

/** Belirli bir yer: ilçesi biliniyorsa ilçe, bilinmiyorsa il merkezi. */
export type Nokta = { ad: string; il: string; koord: [number, number] };
/** Uzaklığın ölçüldüğü yer: il adı (il merkezi, 55 km) ya da sefer noktası (65 km) */
export type Merkez = string | Nokta;

export const merkezIli = (m: Merkez): string => (typeof m === "string" ? m : m.il);
export const merkezAdi = (m: Merkez): string => (typeof m === "string" ? m : m.ad);
export const cevreKm = (m: Merkez): number => (typeof m === "string" ? YAKIN_CEVRE_KM : SEFER_CEVRE_KM);

/** "Tosya" → Tosya ilçe merkezi; tabloda yoksa bağlı ilin merkezi; il tanınmazsa null. */
export function yerNoktasi(yer: string | null | undefined): Nokta | null {
  const il = ilBul(yer);
  if (!il) return null;
  const metin = sadelestir(yer ?? "");
  const ilce = ILCE_DESEN.find((d) => d.il === il && d.desen.test(metin));
  if (ilce) return { ad: ilce.ad, il, koord: ilce.koord };
  const koord = ilKoordinati(il);
  return koord ? { ad: il, il, koord } : null;
}

/** Noktanın çevresine (65 km) merkezi ya da bilinen bir ilçesi giren iller; noktanın kendi ili ilk sırada. */
export function noktaIlleri(nokta: Nokta): string[] {
  const iller = new Set<string>([nokta.il]);
  for (const il of ILLER) {
    const k = ilKoordinati(il);
    if (k && haversineKm(nokta.koord, k) <= SEFER_CEVRE_KM) iller.add(il);
  }
  for (const [, il, lat, lon] of ILCELER) if (haversineKm(nokta.koord, [lat, lon]) <= SEFER_CEVRE_KM) iller.add(il);
  return [...iller];
}

export type Yakinlik = {
  /** Kuş uçuşu km (yaklaşık); belirsizse null */
  km: number | null;
  /** Mesafe neye göre: ilçe merkezi, il merkezi ya da bilinmiyor */
  tur: "ilce" | "il" | "belirsiz";
  /** Hesapta kullanılan yer adı */
  yer: string | null;
};

/** İlanın yükleme noktasının seçilen il merkezine / sefer noktasına uzaklığı. */
export function yuklemeYakinligi(merkezYer: Merkez, ilan: { nereden: string | null; cikisIl: string | null }): Yakinlik {
  const merkez = typeof merkezYer === "string" ? ilKoordinati(merkezYer) : merkezYer.koord;
  if (!merkez) return { km: null, tur: "belirsiz", yer: null };
  const metin = sadelestir(ilan.nereden ?? "");
  const cikis = ilBul(ilan.cikisIl);
  // Aynı adlı ilçe başka ilde olabilir: çıkış iliyle uyuşanı seç
  const ilce = ILCE_DESEN.find((d) => d.desen.test(metin) && (!cikis || d.il === cikis));
  if (ilce) return { km: Math.round(haversineKm(merkez, ilce.koord)), tur: "ilce", yer: ilce.ad };
  const yalnizIl = !metin || (cikis !== null && sadelestir(cikis) === metin.trim());
  if (cikis && yalnizIl) {
    const k = ilKoordinati(cikis);
    if (k) return { km: Math.round(haversineKm(merkez, k)), tur: "il", yer: cikis };
  }
  return { km: null, tur: "belirsiz", yer: cikis };
}

/**
 * Yakın çevrede mi? Bilinen nokta: ≤55 km. Bilinmeyen nokta yalnız seçilen
 * ilin içindeyse gösterilir (mesafe "belirsiz" diye işaretlenir), komşu ilde
 * kesin olmadığı için gösterilmez.
 */
export function yakinCevredeMi(merkez: Merkez, ilan: { nereden: string | null; cikisIl: string | null }, y = yuklemeYakinligi(merkez, ilan)): boolean {
  if (y.km !== null) return y.km <= cevreKm(merkez);
  return ilBul(ilan.cikisIl) === ilBul(merkezIli(merkez));
}

/** Kartta gösterilecek kısa açıklama */
export function yakinlikYazisi(merkez: Merkez, y: Yakinlik): string {
  const ad = merkezAdi(merkez);
  if (y.km === null) return `${y.yer ?? merkezIli(merkez)} ili içinde · mesafe belirsiz`;
  if (y.km === 0) return `${ad} merkez`;
  return `${ad} merkezine ~${y.km} km${y.tur === "il" ? " (il merkezi)" : ` · ${y.yer}`}`;
}

/**
 * Yük Bul sırası: 0 = bulunulan ilden çıkan (ilin uzak ilçesi dahil),
 * 1 = başka ilden ama ≤55 km (seferde 65), 2 = diğer.
 */
export function yakinlikKademesi(merkez: Merkez, ilan: { nereden: string | null; cikisIl: string | null }): 0 | 1 | 2 {
  const cikis = ilBul(ilan.cikisIl);
  if (cikis !== null && cikis === ilBul(merkezIli(merkez))) return 0;
  return yakinCevredeMi(merkez, ilan) ? 1 : 2;
}

/**
 * Bildirim çevresi: araç bir İLDE duruyorsa o ilden çıkan her yük (uzak ilçesi dahil) + 55 km çevre.
 * 28.12: araç Ankara'dayken Beypazarı (81 km) ve Polatlı (72 km) yükleri "uzak" sayılıp hiç bildirilmiyordu.
 * Açık seferde merkez boşaltma noktasıdır; orada yalnız 65 km çevre geçerli kalır.
 */
export function bildirimCevresindeMi(merkez: Merkez, ilan: { nereden: string | null; cikisIl: string | null }): boolean {
  return typeof merkez === "string" ? yakinlikKademesi(merkez, ilan) <= 1 : yakinCevredeMi(merkez, ilan);
}

/** Bilinen en yakın nokta bundan uzaksa (yurt dışı, deniz) il söylenmez */
const EN_YAKIN_SINIR_KM = 120;

/** Koordinatın ili: en yakın ilçe / il merkezine göre (il sınırında yaklaşıktır). */
export function enYakinIl(enlem: number, boylam: number): string | null {
  if (!Number.isFinite(enlem) || !Number.isFinite(boylam)) return null;
  let enIyi: { il: string; km: number } | null = null;
  const dene = (il: string, koord: [number, number]) => {
    const km = haversineKm([enlem, boylam], koord);
    if (!enIyi || km < enIyi.km) enIyi = { il, km };
  };
  for (const [, il, lat, lon] of ILCELER) dene(il, [lat, lon]);
  for (const il of ILLER) {
    const k = ilKoordinati(il);
    if (k) dene(il, k);
  }
  const sonuc = enIyi as { il: string; km: number } | null;
  return sonuc && sonuc.km <= EN_YAKIN_SINIR_KM ? sonuc.il : null;
}
