import { createHash } from "node:crypto";
import { illeriBul, sadelestir } from "@/lib/iller";

/**
 * AI'a gitmeden önce mesajı eleyen ucuz kontroller.
 * Asıl maliyet tasarrufu burada: elenen mesaj hiç token harcamaz.
 */

/** Yük ilanı olmayan ama şehir adı geçen / çöp mesajlar — her zaman elenir. */
const SPAM_KALIPLARI = [
  "evden eve", "ev tasima", "parca esya", "asansorlu", "ceyiz",
  "ogrenci tasima", "personel servis", "oto kurtarma", "cekici hizmet",
  "kurye", "moto kurye",
  "surucu araniyor", "sofor araniyor", "eleman araniyor", "is ilani",
  "ensest", "ifsa", "sanal yok", "escort", "gizli numara", "sohbet hatti",
  "kripto", "bitcoin", "forex", "bahis", "iddaa", "casino",
  "vip bayan", "masoz", "otel oda", "resepsiyon",
  "724 evden", "asansorlu tasima",
];

/**
 * Gerçek yük listelerinde de geçen kelimeler (23.11 ölçümü: "7/24 yükleme", "7/24 sarım",
 * altta "kanalımıza katılın / reklam", "acil araç aranıyor"): yalnız mesajda güçlü yük
 * işareti YOKSA elenir. Eskiden bunlar yüzünden günde yüzlerce gerçek ilan çöpe gidiyordu.
 */
const YUMUSAK_SPAM = [
  "arac araniyor", "araclar araniyor", "kanalimiza katil", "gruba davet", "reklam", "sponsor",
  "saatlik", "gecelik", "saatlik yada", "gecelik yada",
  "musaitiz", "müsaitiz", "arkadasiz", "arkadaşız", "elden odeme", "elden ödeme", "yazz", "yazın abiler",
  "7/24",
];

/** En az iki il + tır/ton/dorse/yükleme gibi bir yük kelimesi: bu mesaj büyük ihtimalle yük. */
const YUK_KELIMESI = /(^|\s)(tir|tira|tirlar|dorse|13 ?60|1360|ton|tonaj|yukler|yukleme|yuklemeli|bosaltir|bosaltma|tente|tenteli|damper|palet|navlun|sevkiyat)(\s|$)/;
export function gucluYukMu(sade: string): boolean {
  return YUK_KELIMESI.test(sade) && new Set(illeriBul(sade)).size >= 2;
}

/** İlan sinyali: rota / fiyat / telefon / araç tipi. */
const ROTA_ISARETI =
  /[→➡➜—–▶►👉\->]|(\b(den|dan|ten|tan|nereye|nereden)\b)|(\/\s*[a-zçğıöşü])/iu;
const FIYAT_ISARETI =
  /(\d{3,})\s*(\+|tl|₺|kdv)|(\/\s*ton)|(\b(komple|navlun|bin)\b)/i;
const TELEFON_ISARETI =
  /(?:\+?90|0)\s*5\d{2}[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}|(?:\+?90|0)(?:[\s.-]*\d){10}/;
const ARAC_ISARETI =
  /\b(tenteli|frigo|damper|lowbed|kamyon|kamyonet|tir|tır|dorse|sal\b|kirkayak)/i;

export type ElemeSebebi =
  | "KISA"
  | "SPAM"
  | "IL_YOK"
  | "SINYAL_YOK"
  | "BOLGE_DISI"
  | "SATIR_TEKRAR"
  | "TEKRAR"
  | null;

/** metinHash tekrar penceresi — dedupHash 48s kova ile aynı mantık. */
export const METIN_HASH_PENCERE_MS = 48 * 60 * 60 * 1000;

/**
 * Metnin birebir tekrar anahtarı.
 * 48s kova: süre dolunca aynı metin yeniden kuyruğa girebilir
 * (firma her gün aynı ilanı atar).
 */
export function metinHashUret(metin: string, zaman = new Date()): string {
  const kova = Math.floor(zaman.getTime() / METIN_HASH_PENCERE_MS);
  return createHash("sha1")
    .update(`b${kova}|${sadelestir(metin)}`)
    .digest("hex")
    .slice(0, 32);
}

/** Tek satırın tekrarını yakalamak için (telefon ve tek-illi satırlarda ortak çıkış ili dahil). */
export function satirHashUret(satir: string, ekBaglam = ""): string {
  const temel = ekBaglam ? `${ekBaglam}|${sadelestir(satir)}` : sadelestir(satir);
  return createHash("sha1").update(temel).digest("hex").slice(0, 32);
}

function telefonAnahtarlariCikar(metin: string): string[] {
  const eslesmeler = [
    ...(metin.match(/(?:\+?90|0)?\s*5\d{2}[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}/g) || []),
    ...(metin.match(/(?:\+?90|0)(?:[\s.-]*\d){10}/g) || []),
  ];
  const kume = new Set<string>();
  for (const h of eslesmeler) {
    let r = h.replace(/\D/g, "");
    if (r.startsWith("90") && r.length >= 12) r = `0${r.slice(2)}`;
    else if (r.startsWith("090") && r.length === 13) r = `0${r.slice(3)}`;
    else if (r.length === 10 && r.startsWith("5")) r = `0${r}`;
    if (r.length >= 11 && r.startsWith("05")) kume.add(r.slice(0, 11));
  }
  return [...kume].sort();
}

/**
 * Yem ilan: uygulama satmak için otomatik üretilen sahte listeler (21.11'de listedeki
 * ilanların ~%40'ı). Hep aynı kalıp: "Bugün için nakliye görevi / Bugünkü taşıma görevi /
 * Bugün yapılacak sevkiyat", Türkiye'nin her yerinden 8–10 rota ve araç olarak tüm tiplerin
 * sayıldığı "Kapalı/Tenteli/Yüksek Yan/Açık/Frigo/Damperli". Gerçek yükçü böyle yazmaz.
 */
const YEM_ARAC = "(kapali|tenteli|acik|frigo|damperli|yuksek yan)";
/** Araç tiplerini art arda 4+ sayma ("Kapalı/Tenteli/Yüksek Yan/Açık…"). */
const YEM_ARAC_LISTESI = new RegExp(`(${YEM_ARAC} ){3,}${YEM_ARAC}`);
const YEM_BASLIK =
  /(^|\s)((bugun(ku)?|gunun|gunluk)( icin)? (nakliye|tasima|sevkiyat|lojistik) gorevi|bugun (yapilacak|planlanan) (sevkiyat|tasima|nakliye))/;
const YEM_CUMLE =
  /surucu arkadaslar lutfen bana whatsapp|mesaj icin whatsapp kullanabilirsiniz|yukaridaki firma telefon bu listedeki guzergahlar|bana whatsapp tan mesaj atabilir misiniz/;
/** Aynı şebekenin sıralı aldığı hat blokları (21.11 ölçümü). */
const YEM_NUMARA = /(^|\D)0?(5015972\d{3}|555897\d{4}|555898\d{4}|535732\d{4}|536032\d{4}|501600\d{4}|501624\d{4}|506353\d{4})(\D|$)/;

export function yemIlanMi(sade: string): boolean {
  const s = sade.trim();
  if (YEM_ARAC_LISTESI.test(s) || YEM_BASLIK.test(s) || YEM_CUMLE.test(s)) return true;
  if (/^tasima yuku 0?5\d{9}/.test(s)) return true;
  return YEM_NUMARA.test(s.replace(/(\d)\s(?=\d)/g, "$1"));
}

function spamMi(sade: string): boolean {
  if (yemIlanMi(sade) || SPAM_KALIPLARI.some((k) => sade.includes(sadelestir(k)))) return true;
  return YUMUSAK_SPAM.some((k) => sade.includes(sadelestir(k))) && !gucluYukMu(sade);
}

/** Rota / fiyat / telefon / araç — ilan sinyali (keşif + budama paylaşır). */
export function ilanSinyaliVarMi(metin: string): boolean {
  return (
    ROTA_ISARETI.test(metin) ||
    FIYAT_ISARETI.test(metin) ||
    TELEFON_ISARETI.test(metin) ||
    ARAC_ISARETI.test(metin)
  );
}

/** Metin listesinde ilan sinyali oranı (0–1). */
export function ilanSinyalOrani(metinler: string[]): number {
  const dolu = metinler.map((m) => m.trim()).filter(Boolean);
  if (dolu.length === 0) return 0;
  const hit = dolu.filter((m) => ilanSinyaliVarMi(m)).length;
  return hit / dolu.length;
}

/** Kısa mesaj eşiği. Telefondaysa uzunluk yok sayılır. */
const KISA_ESIK = 25;

/**
 * Mesaj AI'a gönderilmeli mi? Gönderilmemeliyse sebebini döndürür.
 * `hedefIller` boşsa bölge kontrolü yapılmaz.
 *
 * `illeriBul` ilçe/semt takma adlarını da çözer (Ostim→Ankara, Gebze→Kocaeli).
 * Tablo tutmazsa bile rota/telefon/araç sinyali varsa ELEME — AI karar versin;
 * yanlış eleme, gereksiz AI çağrısından pahalıdır.
 */
export function elemeSebebi(metin: string, hedefIller: Set<string>): ElemeSebebi {
  const ham = metin.trim();
  const telefonVar = TELEFON_ISARETI.test(ham);
  const sade = sadelestir(ham);

  // Spam önce — kısa eskort/hizmet reklamı IL_YOK/KISA'ya düşmesin
  if (spamMi(sade)) return "SPAM";

  if (ham.length > 8000) return "KISA";
  // Telefon VEYA rota/fiyat/araç sinyali varsa kısa olsa da kuyruğa
  if (ham.length < KISA_ESIK && !telefonVar && !ilanSinyaliVarMi(ham)) {
    return "KISA";
  }

  const iller = illeriBul(ham);
  const sinyal = ilanSinyaliVarMi(ham);

  if (iller.length === 0) {
    // İlçe tablosu kaçırdıysa / bilinmeyen yer — şüpheliyse kuyruğa
    if (sinyal) return null;
    return "IL_YOK";
  }

  if (!sinyal) return "SINYAL_YOK";

  if (hedefIller.size > 0 && !iller.some((il) => hedefIller.has(il))) {
    return "BOLGE_DISI";
  }
  return null;
}

/**
 * Mesajı satırlara böler. Emoji/bullet ile başlayan parçalar da satır sayılır.
 * Yön okları (▶️, 👉) satır içi ayırıcı değildir ("BOLU ▶️ İSTANBUL" bölünürse "BOLU" <6 kar diye silinir!).
 * Pipe (|) ise yalnız tüm dilimler >=6 karakterse alt satıra bölünür.
 */
export function satirlaraBol(metin: string): string[] {
  const hamSatirlar = metin
    .replace(/(📍|🚛|🚚|⛔|✨|⭐|🟡|🔴|🏀|✈️|•|●|▪|✅|🔸)/gu, "\n$1")
    .split("\n");
  const parcalar: string[] = [];
  for (const ham of hamSatirlar) {
    if (!ham.includes("|")) {
      parcalar.push(ham);
      continue;
    }
    const dilimler = ham
      .split("|")
      .map((d) => d.trim())
      .filter(Boolean);
    if (dilimler.length >= 2 && dilimler.every((d) => d.length >= 6)) {
      parcalar.push(...dilimler);
    } else {
      parcalar.push(ham);
    }
  }
  return parcalar.map((s) => s.trim()).filter((s) => s.length >= 6);
}

/** "ANKARA YÜKLEME" / "çıkışlı" / "yüklemeli" — varışsız çıkış sinyali. */
/** `sadelestir` çıktısında aranır: "YÜKLEMELİ" (İ) ve "çıkışlı" \b ile ham metinde eşleşmiyor. */
const YUKLEME_KALIP = /\b(yukleme|yuklemeli|cikisli|cikis)\b/;

export function yuklemeIfadesiVarMi(metin: string): boolean {
  return YUKLEME_KALIP.test(sadelestir(metin));
}

/** Telefon regex — kurtarma / kayıt felsefesi için. */
export function telefonVarMi(metin: string): boolean {
  return TELEFON_ISARETI.test(metin);
}

/**
 * Rota satırı gibi görünenler. Bunlar satır hash ile tekrar kontrol edilir.
 * Başlık / telefon / firma satırları bağlam olarak her zaman korunur.
 */
export function rotaSatiriMi(satir: string): boolean {
  const sade = sadelestir(satir);
  if (sade.length < 6) return false;
  // Fiyat + yer veya ok işareti içeren satırlar rota adayıdır.
  if (FIYAT_ISARETI.test(satir) && illeriBul(satir).length > 0) return true;
  if (/[→➡➜▶►👉]/u.test(satir) && illeriBul(satir).length > 0) return true;
  // "VAN 2400+" gibi kısa fiyat satırları. Telefon (05xx...) yakalanmasın
  // diye sayı 3-4 hane ve satır sonunda (veya + ile) bitmeli.
  if (
    /^[A-ZÇĞİÖŞÜa-zçğıöşü.\s]{2,40}\s+(?!5)\d{3,4}\+?\s*$/i.test(satir.trim())
  ) {
    return illeriBul(satir).length > 0;
  }
  // Ortak çıkış listeleri: "EDREMİT TIR", "ADANA KAPALI TIR" (tek il + araç)
  // → rota say ki DÜZCE YÜKLEMELİ + satır varış istisnası çalışsın.
  if (
    illeriBul(satir).length === 1 &&
    /\b(tir|tır|kamyon|kamyonet|dorse|tenteli|kapali|frigo|kirkayak|10\s*teker)\b/i.test(
      sade
    )
  ) {
    return true;
  }
  // "ANKARA - ÇORUM 13 60 TIR", "POLATLI-BURSA DAMPER": ok/fiyat yok ama satırda iki ayrı il var.
  // 24.11'e kadar bunlar rota sayılmıyordu; liste tek parça gidiyor, bir satırdaki araç tipi
  // bütün listeyi eliyordu.
  if (satir.length <= 140 && !satir.toLowerCase().includes("http") && new Set(illeriBul(satir)).size >= 2) return true;
  return false;
}

/** Bir AI çağrısına en fazla bu kadar rota satırı gider (FAZ 1 maliyet). */
export const AI_MAX_ROTA_PARCA = Number(process.env.AI_MAX_ROTA_PARCA || 5);

/** Mesajdaki rota satırı adedi; rota yoksa düz metin = 1 birim. */
export function rotaSatirSayisi(metin: string): number {
  const n = satirlaraBol(metin).filter(rotaSatiriMi).length;
  return n > 0 ? n : 1;
}

/**
 * Firma / telefon / tarih / başlık — her rota parçasına yeniden eklenir.
 * Girdi ucuz; telefonsuz rota işe yaramaz.
 */
export function ortakBaglamSatirlari(metin: string): string[] {
  const satirlar = satirlaraBol(metin);
  const hamBaglam: string[] = [];
  for (const satir of satirlar) {
    if (rotaSatiriMi(satir)) continue;
    hamBaglam.push(satir);
  }

  // Önce metin bağlamını 8 satırla sınırla, ardından altta kalmış telefonları ZORUNLU ekle
  // (aksi halde uzun üst başlıklarda en alttaki telefon satırı .slice(0, 10) ile kesiliyordu!).
  const baglam = hamBaglam.slice(0, 8);
  const telefonlar = [
    ...(metin.match(/(?:\+?90|0)\s*5\d{2}[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}/g) || []),
    ...(metin.match(/(?:\+?90|0)(?:[\s.-]*\d){10}/g) || []),
  ];
  for (const t of telefonlar) {
    const sade = t.replace(/\D/g, "").slice(-10);
    if (sade.length === 10 && !baglam.some((b) => b.replace(/\D/g, "").includes(sade))) {
      baglam.push(t.trim());
    }
  }

  return baglam.slice(0, 12);
}

/**
 * Komisyoncu listesini AI çağrılarına böler: ortak bağlam +
 * en fazla `maxRota` rota. 30 rotalık mesaj → 6 çağrı; her çağrıda
 * telefon/firma tekrar gider.
 */
export function mesajiAiParcalarinaBol(
  metin: string,
  maxRota = AI_MAX_ROTA_PARCA
): string[] {
  const ham = metin.trim();
  if (!ham) return [];
  const limit = Math.max(1, Math.floor(maxRota) || 5);
  const satirlar = satirlaraBol(ham);
  if (satirlar.length === 0) return [ham];

  const rotalar = satirlar.filter(rotaSatiriMi);
  if (rotalar.length === 0) return [ham];
  if (rotalar.length <= limit) return [ham];

  const baslik = ortakBaglamSatirlari(ham);
  const parcalar: string[] = [];
  for (let i = 0; i < rotalar.length; i += limit) {
    const dilim = rotalar.slice(i, i + limit);
    parcalar.push(
      [
        ...baslik,
        baslik.length
          ? "(Yukarıdaki firma/telefon/tarih bu listedeki tüm güzergahlar için ortaktır.)"
          : null,
        ...dilim,
      ]
        .filter(Boolean)
        .join("\n")
    );
  }
  return parcalar;
}

function mesajRotaSatirHashleri(metin: string): { satir: string; hash: string }[] {
  const satirlar = satirlaraBol(metin);
  if (satirlar.length === 0) return [];
  const mesajTel = telefonAnahtarlariCikar(metin).join(",");
  const baglamMetin = satirlar.filter((s) => !rotaSatiriMi(s)).join("\n");
  const ilkBaglamIl = illeriBul(baglamMetin)[0] || "";

  let aktifYuklemeIl = "";
  const sonuc: { satir: string; hash: string }[] = [];
  for (const satir of satirlar) {
    if (!rotaSatiriMi(satir)) {
      if (yuklemeIfadesiVarMi(satir)) {
        const baslikIl = illeriBul(satir)[0];
        if (baslikIl) aktifYuklemeIl = baslikIl;
      }
      continue;
    }
    const satirTel = telefonAnahtarlariCikar(satir).join(",") || mesajTel;
    const satirIller = [...new Set(illeriBul(satir))];
    const baglamIl = satirIller.length < 2 ? aktifYuklemeIl || ilkBaglamIl : "";
    const ekBaglam = [satirTel, sadelestir(baglamIl)].filter(Boolean).join("|");
    sonuc.push({ satir, hash: satirHashUret(satir, ekBaglam) });
  }
  return sonuc;
}

/** Mesajdaki rota satırlarının hash listesi (DB sorgusu için). */
export function rotaHashleri(metin: string): string[] {
  const rotaListesi = mesajRotaSatirHashleri(metin);
  if (rotaListesi.length === 0) return [metinHashUret(metin)];
  return [...new Set(rotaListesi.map((r) => r.hash))];
}

/**
 * Daha önce görülmüş rota satırlarını çıkarır.
 * Bağlam satırları (başlık, telefon) korunur ki AI çıkış yerini kaybetmesin.
 * Yeni rota yoksa `metin` boş döner → mesaj kuyruğa alınmaz.
 */
export function yeniSatirlariSec(
  metin: string,
  bilinenHashler: Set<string>
): { metin: string; yeniHashler: string[]; atlanan: number } {
  const satirlar = satirlaraBol(metin);
  if (satirlar.length === 0) {
    return { metin: metin.trim(), yeniHashler: [], atlanan: 0 };
  }

  const rotaListesi = mesajRotaSatirHashleri(metin);
  const yeniRotalar: string[] = [];
  const yeniHashler: string[] = [];
  let atlanan = 0;

  for (const { satir, hash } of rotaListesi) {
    if (bilinenHashler.has(hash)) {
      atlanan += 1;
      continue;
    }
    yeniRotalar.push(satir);
    yeniHashler.push(hash);
  }

  // Hiç rota satırı yoksa (tek güzergahlı düz metin) tüm mesajı hash'le.
  if (yeniRotalar.length === 0 && atlanan === 0) {
    const hash = metinHashUret(metin);
    if (bilinenHashler.has(hash)) {
      return { metin: "", yeniHashler: [], atlanan: 1 };
    }
    return { metin: metin.trim(), yeniHashler: [hash], atlanan: 0 };
  }

  if (yeniRotalar.length === 0) {
    return { metin: "", yeniHashler: [], atlanan };
  }

  const baslik = ortakBaglamSatirlari(metin);
  return {
    metin: [...baslik, ...yeniRotalar].join("\n"),
    yeniHashler,
    atlanan,
  };
}
