import { ilBul, sadelestir } from "@/lib/iller";

export const ARAC_TIPLERI = [
  { kod: "TENTELI", ad: "Tenteli" },
  { kod: "FRIGO", ad: "Frigo" },
  { kod: "DAMPER", ad: "Damper" },
  { kod: "KAPALI_KASA", ad: "Kapalı kasa" },
  { kod: "LOWBED", ad: "Lowbed" },
  { kod: "SAL_DORSE", ad: "Sal / açık dorse" },
  { kod: "KAMYON", ad: "Kamyon / kamyonet" },
  { kod: "DIGER", ad: "Diğer" },
] as const;

export type AracTipiKodu = (typeof ARAC_TIPLERI)[number]["kod"];

const KOD_ADLARI = new Map<string, string>(
  ARAC_TIPLERI.map((a) => [a.kod, a.ad])
);

export function aracTipiAdi(kod: string | null): string | null {
  return kod ? (KOD_ADLARI.get(kod) ?? null) : null;
}

/**
 * Standart tır kasa ailesi: tenteli, kapalı kasa/dorse ve açık kasa/dorse.
 * İlan sahipleri bu üçünü çoğu zaman birbirinin yerine yazar veya sadece "tır" der;
 * biri seçiliyse üçü ve açık/kapalı belirtmeyen düz "tır" ilanları birlikte gelir.
 */
export const STANDART_TIR_KODLARI: readonly AracTipiKodu[] = [
  "TENTELI",
  "KAPALI_KASA",
  "SAL_DORSE",
] as const;

export function standartTirGenislet(kodlar: AracTipiKodu[]): AracTipiKodu[] {
  if (!kodlar.some((k) => STANDART_TIR_KODLARI.includes(k))) return kodlar;
  return [...new Set([...kodlar, ...STANDART_TIR_KODLARI])];
}

/**
 * Tip → kabul kelimeleri (FAZ 3). Eşleşme sadelestir sonrası yapılır.
 * Tenteli / kapalı kasa / açık dorse standart tır ailesi; diğerleri red tarafına düşer.
 */
const TIP_KELIMELER: Record<AracTipiKodu, string[]> = {
  TENTELI: [
    "tenteli", "tente", "tenteli kasa", "branda", "brandali",
    "perdeli", "perde", "surgulu perde",
  ],
  KAPALI_KASA: ["kapali kasa", "kapali dorse", "kapali tir", "kapali", "box"],
  FRIGO: ["frigo", "frigorifik", "sogutuculu", "sogutmali", "termo"],
  DAMPER: ["damper", "damperli", "danper", "danperli", "dampir", "kaya tipi"],
  LOWBED: ["lowbed", "low bed", "lowbet", "havuzlu"],
  SAL_DORSE: [
    "sal dorse", "acik dorse", "acik kasa", "acik tir", "platform", "flatbed",
    "kisadorse", "kisa dorse", "kisa-dorse", "kisadors",
    // "sal" tek başına çok kısa; kelime sınırı ile bakılır
  ],
  // panelvan / isuzu / transit / on teker / kırkayak: küçük araç ve kamyon sınıfı (tır sistemine girmemeli)
  KAMYON: [
    "kamyonet", "kirkayak", "kirk ayak", "40 ayak",
    "10 teker", "on teker", "8 teker", "sekiz teker", "6 teker", "alti teker",
    "kamyon", "panelvan", "panel van", "pikap",
    "isuzu", "npr", "nkr", "mitsubishi", "canter", "fuso",
    "transit", "ducato", "sprinter", "master", "iveco daily",
    "doblo", "fiorino", "crafter", "transporter", "bongo", "h100", "h 100",
  ],
  // "konteyner" tek başına ("konteynerden aktarma 13.60 tenteli", "Mersin Konteyner Limanı") DIGER sayılmaz; şasi/dorse olmalı
  DIGER: ["tanker", "silobas", "konteyner sasi", "konteyner dorse", "kilcik dorse", "romork", "havuz dorse", "havuz kasa"],
};

/** Kod üretiminde kullanılan düz liste (öncelik: metinde ilk geçen). */
const ANAHTARLAR: { kod: AracTipiKodu; kelimeler: string[] }[] = (
  Object.entries(TIP_KELIMELER) as [AracTipiKodu, string[]][]
).map(([kod, kelimeler]) => ({ kod, kelimeler }));

function kelimeVar(sade: string, kelime: string): boolean {
  if (kelime.includes(" ")) return sade.includes(kelime);
  // Tek kelime: sınırlı eşleşme ("sal" → "saldir" olmasın)
  return new RegExp(`(^|\\s)${kelime}(\\s|$)`).test(sade);
}

function tipKelimeSkoru(sade: string, kod: AracTipiKodu): number {
  let skor = 0;
  for (const k of TIP_KELIMELER[kod]) {
    if (kelimeVar(sade, k)) skor += k.includes(" ") ? 2 : 1;
  }
  // "sal" özel: SAL_DORSE
  if (kod === "SAL_DORSE" && kelimeVar(sade, "sal")) skor += 1;
  return skor;
}

/**
 * "13.60 tır", "13,60 TIR", "1360 dorse" → metre (standart tenteli).
 * Navlun / fiyat DEĞİL — araç özelliği.
 */
export function tirUzunlukMetre(metin: string | null | undefined): number | null {
  if (!metin) return null;
  const ham = metin.replace(/\s+/g, " ");
  const kalip =
    /(?<!\d)(1[34][.,]60|1[34][.,]6|13\.?60|1360|14\.?60|1460)(?!\d)\s*(?:m|mt|metre)?\s*(?:tir|tır|dorse|tente|tenteli|treyler|trailer|mega|jumbo|kapali|kapalı|acik|açık|sal|kasa|frigo)/i;
  const ters =
    /(?:tir|tır|dorse|tente|tenteli|treyler|trailer|mega|jumbo|kapali|kapalı|acik|açık)\s*(?:boyu|uzunluk|:)?\s*(?<!\d)(1[34][.,]60|1[34][.,]6|13\.?60|1360|14\.?60|1460)(?!\d)/i;
  const m = ham.match(kalip) || ham.match(ters);
  if (!m) return null;
  const hamSayi = m[1].replace(",", ".");
  if (hamSayi === "1360" || hamSayi === "13.60" || hamSayi === "13.6") return 13.6;
  if (hamSayi === "1460" || hamSayi === "14.60" || hamSayi === "14.6") return 14.6;
  const n = Number.parseFloat(hamSayi);
  if (!Number.isFinite(n) || n < 10 || n > 20) return null;
  return Math.round(n * 100) / 100;
}

/** Kamyon ve küçük ticari sınıfı araç (kamyonet, Isuzu, Transit, Sprinter, kırkayak, 6/8/10/on teker vb.). */
export function kamyonSinifiMi(sade: string): boolean {
  return /(^|\s)(ka?m[ay]{1,2}o?n+e?t\w*|kmayon\w*|kamyon\w*|panel ?van\w*|pikap\w*|kirkayak\w*|kirk ayak|40 ayak|(6|8|10|on|alti|sekiz) ?teker\w*|minivan\w*|isuzu\w*|npr|nkr|canter\w*|fuso\w*|transit\w*|ducato\w*|sprinter\w*|iveco daily|doblo\w*|fiorino\w*|crafter\w*|bongo\w*|h ?100)(\s|$)/.test(
    sade
  );
}

/** Metinde tır işareti var mı (ilan birden çok araç sayıyor olabilir: "kamyon / tır"). */
export function tirIsaretiVar(sade: string): boolean {
  return /(^|\s)(tir|tira|tirlar\w*|dorse\w*|cekici\w*|treyler\w*|trailer|mega|jumbo|13 ?60|1360|14 ?60|1460)(\s|$)/.test(sade);
}

const OZEL_DORSE_KODLARI: readonly AracTipiKodu[] = [
  "FRIGO",
  "DAMPER",
  "LOWBED",
  "DIGER",
] as const;

/** "damper olmaz", "frigo hariç", "damper, lowbed olmaz" — istenmeyen tip yazılmış; o kelime tip sayılmasın. */
const OLUMSUZ_OZ = "(?:damper\\w*|danper\\w*|frigo\\w*|lowbed|silobas|tanker|kamyon\\w*|kirkayak)";
const OLUMSUZ_TIP = new RegExp(
  `\\b${OLUMSUZ_OZ}(?:\\s+(?:ve|veya)?\\s*${OLUMSUZ_OZ})*\\s+(?:olmaz|haric|degil|istenmez|girmesin|uygun degil)\\b`,
  "g"
);
function olumsuzTipleriAt(sade: string): string {
  return sade.replace(OLUMSUZ_TIP, " ").replace(/\s+/g, " ").trim();
}

/** Serbest metinden araç tipi kodunu çıkarır; anlaşılmazsa null. */
export function aracKoduBul(metin: string | null | undefined): AracTipiKodu | null {
  if (!metin) return null;
  const sade = olumsuzTipleriAt(sadelestir(metin));
  if (!sade) return null;

  // "13.60 kapalı frigo" veya "açık lowbed" yazıldığında baştaki "kapalı/açık" sıfatı yüzünden
  // KAPALI_KASA / SAL_DORSE sanılmasın; açıkça "veya/tenteli" demiyorsa özel dorse kodu önceliklidir.
  const alternatifVar = /\b(veya|yada|ya da|d[ae] olur|d[ae] olabilir|fark ?etmez)\b/.test(sade) || tipKelimeSkoru(sade, "TENTELI") > 0;
  if (!alternatifVar) {
    for (const ozel of OZEL_DORSE_KODLARI) {
      if (tipKelimeSkoru(sade, ozel) > 0) return ozel;
    }
  }

  // "tır / kamyon" gibi ilanlarda tır da kabul edildiğinden KAMYON koduyla kilitleme;
  // ancak tır işareti YOKSA ve metinde kamyonet/isuzu/on teker/kırkayak geçiyorsa ("açık isuzu", "kapalı kamyonet")
  // baştaki "açık/kapalı" sıfatına aldanmadan doğrudan KAMYON döndür!
  const tirDaVar = tirIsaretiVar(sade);
  if (!tirDaVar && kamyonSinifiMi(sade)) return "KAMYON";
  let enIyi: { kod: AracTipiKodu; yer: number } | null = null;
  for (const { kod, kelimeler } of ANAHTARLAR) {
    if (kod === "KAMYON" && tirDaVar) continue;
    for (const kelime of kelimeler) {
      const yer = sade.indexOf(kelime);
      if (yer < 0) continue;
      if (!enIyi || yer < enIyi.yer) enIyi = { kod, yer };
    }
  }
  if (!enIyi && kelimeVar(sade, "sal")) return "SAL_DORSE";
  return enIyi?.kod ?? null;
}

/**
 * Seçili araç tiplerine uyuyor mu?
 * - Tip yazılmamışsa / sadece "tır" yazıyorsa eleme (belirsiz → kartta sarı uyarı).
 * - Standart tır kasa ailesinden (tenteli / kapalı kasa / açık dorse) biri seçiliyse üçü de geçer.
 * - Red tip kelimesi var, kabul yoksa ele.
 * - Kod seçilenlerin dışındaysa ele.
 * - "açık veya kapalı" → tenteli/kapalı/açık kabul edenler için OK.
 * - kısadorse → damper kabul edilmiyorsa RED.
 */
export function aracMetniUyuyorMu(
  aracTipi: string | null | undefined,
  aracTipiKod: string | null | undefined,
  kabulKodlari: AracTipiKodu[],
  /** true: yalnız seçilen dorse (ör. sadece açık dorse) — tenteli/kapalı ailesine genişletme */
  yalniz = false
): boolean {
  if (kabulKodlari.length === 0) return true;
  const etkinKodlar = yalniz ? kabulKodlari : standartTirGenislet(kabulKodlari);

  const hamSade = sadelestir(aracTipi || "");
  const sade = olumsuzTipleriAt(hamSade);
  // "damper olmaz tenteli": AI kodu DAMPER yazmış olabilir — olumsuz ifade varsa kodu metinden yeniden bul
  const kod =
    sade !== hamSade
      ? aracKoduBul(aracTipi)
      : (aracTipiKod as AracTipiKodu | null) || aracKoduBul(aracTipi);

  if (!sade && !kod) return true; // belirsiz — geçir

  // kısadorse / kısa dorse — 13.60 tırdan ayrı bir dorse (çoğu dökme / damper işi);
  // ancak "kısa dorse olmaz/hariç" deniyorsa veya "13.60 / açık / tenteli veya kısadorse" gibi alternatif varsa standart tır da geçer.
  if (
    /(^|\s)(kisadorse|kisadors|kisa dorse|kisa-dorse)(\s|$)/.test(sade) &&
    !/(kisadorse|kisadors|kisa dorse|kisa-dorse)\s+(olmaz|haric|uygun degil|girmesin)/.test(sade)
  ) {
    const digerTirAlternatifi =
      /\b(13 ?60|1360|tenteli|tente|kapali)\b/.test(sade) ||
      (/\b(veya|yada|ya da)\b/.test(sade) && /\b(acik|tir|dorse)\b/.test(sade));
    if (!digerTirAlternatifi) {
      return etkinKodlar.includes("DAMPER");
    }
  }

  // "açık veya kapalı" / "açık/kapalı" — ikisinden biri bizde varsa kabul
  if (
    /acik\s*(veya|\/|,|\+|ve)\s*kapali|kapali\s*(veya|\/|,|\+|ve)\s*acik/.test(
      sade
    ) &&
    (etkinKodlar.includes("TENTELI") ||
      etkinKodlar.includes("KAPALI_KASA") ||
      etkinKodlar.includes("SAL_DORSE"))
  ) {
    return true;
  }

  // Kamyon / kamyonet kabul edilmiyorsa: metinde kamyon sınıfı (çoğul, ek ve sık
  // yazım hatası dahil) geçip tır işareti (tır, dorse, çekici, 13.60) yoksa red.
  // "Kapalı kamyonet" eskiden "kapalı" kelimesiyle kapalı kasa tır sanılıp geçiyordu.
  if (!etkinKodlar.includes("KAMYON") && kamyonSinifiMi(sade) && !tirIsaretiVar(sade)) {
    return false;
  }

  // "13.60 kapalı frigo" veya "açık lowbed": buradaki "kapalı/açık" özel dorsenin sıfatıdır;
  // bizde o özel dorse yoksa ("veya / tenteli" gibi açık alternatif de yoksa) ele.
  const acikAlternatif = /\b(veya|yada|ya da|d[ae] olur|d[ae] olabilir|fark ?etmez)\b/.test(sade) || tipKelimeSkoru(sade, "TENTELI") > 0;
  if (!acikAlternatif) {
    for (const ozel of OZEL_DORSE_KODLARI) {
      if (!etkinKodlar.includes(ozel) && tipKelimeSkoru(sade, ozel) > 0) {
        return false;
      }
    }
  }

  let kabulSkor = 0;
  for (const k of etkinKodlar) kabulSkor += tipKelimeSkoru(sade, k);

  // "Kapalı, Kamyonet, Kamyon" — ilan uygun araçları sayıyor; bizimki listede.
  if (kabulSkor > 0) return true;

  // "Tır/Kamyon": ilan tırı da kabul ediyor — kamyon kelimesi red sebebi değil
  const tirDaOlur = tirIsaretiVar(sade);
  if (kod && !etkinKodlar.includes(kod) && !(kod === "KAMYON" && tirDaOlur)) return false;

  let redSkor = 0;
  for (const tip of ARAC_TIPLERI) {
    if (etkinKodlar.includes(tip.kod)) continue;
    if (tip.kod === "KAMYON" && tirDaOlur) continue;
    redSkor += tipKelimeSkoru(sade, tip.kod);
  }

  if (redSkor > 0 && kabulSkor === 0) return false;
  return true;
}

/** Araç tipi belirtilmemiş mi (sarı uyarı için). */
export function aracBelirsizMi(
  aracTipi: string | null | undefined,
  aracTipiKod: string | null | undefined
): boolean {
  if (aracTipiKod) return false;
  return !sadelestir(aracTipi || "");
}

/** Ayarlardaki çoklu seçimi güvenli koda çevirir. */
export function aracKodlariCozumle(ham: string | null | undefined): AracTipiKodu[] {
  if (!ham) return [];
  const gecerli = new Set(ARAC_TIPLERI.map((a) => a.kod as string));
  const kodlar = ham
    .split(",")
    .map((p) => p.trim().toUpperCase())
    .filter((p): p is AracTipiKodu => gecerli.has(p));
  return [...new Set(kodlar)];
}

/**
 * Yer adı gibi görünen ama araç tipi olan kelimeler.
 * "Çanakkale→Kırkayak" uydurmasını sunucuda kesmek için.
 */
const YER_KARA_EK = [
  "kirkayak", "kir kayak", "sinirsiz damper", "tir",
  "dorse", "treyler", "trailer", "cekici", "lorry",
  "mega", "jumbo", "tent", "frigo", "damper", "lowbed",
  "silobas", "tanker", "konteyner", "romork",
  "kisadorse", "kisa dorse",
];

let yerKaraSet: Set<string> | null = null;

function yerKaraKumesi(): Set<string> {
  if (yerKaraSet) return yerKaraSet;
  const s = new Set<string>();
  for (const kelimeler of Object.values(TIP_KELIMELER)) {
    for (const k of kelimeler) s.add(k);
  }
  s.add("sal");
  for (const k of YER_KARA_EK) s.add(sadelestir(k));
  yerKaraSet = s;
  return s;
}

/** Bu metin yer adı değil, araç tipi / ekipman mı? */
export function aracYerAdiMi(yer: string | null | undefined): boolean {
  const sade = sadelestir(yer || "");
  if (!sade) return false;
  const kara = yerKaraKumesi();
  if (kara.has(sade)) return true;
  // Gerçek bir il/ilçe/OSB adı barındıran ifadeleri ("Mersin Konteyner Limanı", "Ankara Kamyon Garajı",
  // "İstanbul Kapalıçarşı", "Bursa Kapalı") araç kelimesi yüzünden silme!
  if (ilBul(yer) !== null) return false;
  // "sinirsiz damper", "10 teker kirkayak"
  for (const k of kara) {
    if (k.length >= 4 && (sade === k || sade.includes(` ${k}`) || sade.includes(`${k} `))) {
      return true;
    }
  }
  return aracKoduBul(yer) !== null && !sade.includes(" "); // tek kelime araç kodu
}

/**
 * İlan (veya ilgili rota satırı) tır kabul etmeyen küçük araç / kamyonet / Isuzu /
 * 6-8-10 (on) teker / kırkayak işi mi? ("tır veya kamyon" hariç — orada tır da olur.)
 */
export function kucukAracYukuMu(
  ilan: {
    aracTipi?: string | null;
    aracTipiKod?: string | null;
  },
  satirVeyaMetin?: string | null
): boolean {
  const sadeArac = sadelestir(ilan.aracTipi || "");
  const sadeSatir = sadelestir(satirVeyaMetin || "");
  const birlesik = `${sadeArac} ${sadeSatir}`.trim();
  if (!birlesik && ilan.aracTipiKod !== "KAMYON") return false;
  if (tirIsaretiVar(birlesik)) return false;
  if (ilan.aracTipiKod === "KAMYON") return true;
  return kamyonSinifiMi(birlesik);
}
