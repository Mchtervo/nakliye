import { createHash } from "node:crypto";
import { illeriBul, sadelestir } from "@/lib/iller";

/**
 * AI'a gitmeden önce mesajı eleyen ucuz kontroller.
 * Asıl maliyet tasarrufu burada: elenen mesaj hiç token harcamaz.
 */

/** Yük ilanı olmayan ama şehir adı geçen / çöp mesajlar — kelime sınırıyla ve olumsuzlama yoksa elenir. */
const SPAM_KALIPLARI = [
  "evden eve", "ev tasima", "parca esya", "asansorlu tasima", "ceyiz tasima",
  "ogrenci tasima", "personel servis", "oto kurtarma", "cekici hizmet",
  "moto kurye",
  "surucu araniyor", "sofor araniyor", "eleman araniyor", "is ilani",
  "ensest", "ifsa", "sanal yok", "escort", "gizli numara", "sohbet hatti",
  "kripto", "bitcoin", "forex", "bahis", "iddaa", "casino",
  "vip bayan", "masoz",
  "724 evden",
  "satilik tir", "satilik dorse", "satilik cekici", "kiralik dorse",
];

/**
 * Gerçek yük listelerinde de geçen kelimeler: yalnız mesajda güçlü yük işareti YOKSA elenir.
 * Not: "arac araniyor" gerçek yükçülerin en sık kullandığı ifadedir ("yükümüz var araç aranıyor");
 * "7/24" ise sadelestir("7/24")="7 24" olup "0544 127 24 35" gibi telefonları vurduğu için burada TUTULMAZ!
 */
const YUMUSAK_SPAM = [
  "kanalimiza katil", "gruba davet", "sponsor",
  "saatlik yada", "gecelik yada",
  // Selamlaşma/yol sohbeti: mesajda yük satırı varsa mesajı öldürmesin
  "hayirli cumalar", "hayirli sabahlar", "yol durumu", "radar var",
  "musaitiz", "arkadasiz", "yazz", "yazin abiler",
];

const SPAM_OLUMSUZLAMA = /^\s*(degil|yok|yasak|olmaz|haric|alinmaz|yazmasin|atmayin)/;

function spamKalipVarMi(sade: string, kalip: string): boolean {
  const s = sadelestir(kalip);
  if (!s) return false;
  const re = new RegExp(`(?:^|\\s)(${s})(?=\\s|$)`, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(sade)) !== null) {
    const sonrasi = sade.slice(m.index + m[0].length, m.index + m[0].length + 24);
    if (!SPAM_OLUMSUZLAMA.test(sonrasi)) return true;
  }
  return false;
}

/** En az iki il (veya açık yükleme başlığı) + yük/araç kelimesi: bu mesaj büyük ihtimalle gerçek yüktür. */
const YUK_KELIMESI =
  /(^|\s)(tir|tira|tirlar|dorse|13 ?60|1360|14 ?60|1460|ton|tonluk|tonaj|yuk|yuku|yukumuz|yukler|yukleme|yuklemeli|yuklenecek|bosaltir|bosaltma|iner|indirme|teslim|tente|tenteli|kapali|acik|kasa|frigo|frigolu|damper|damperli|lowbed|sal|kirkayak|kamyon|komple|palet|paletli|bigbag|dokme|rulo|sac|demir|cimento|navlun|sevkiyat)(\s|$)/;
export function gucluYukMu(sade: string): boolean {
  if (!YUK_KELIMESI.test(sade)) return false;
  const ilSayisi = new Set(illeriBul(sade)).size;
  return ilSayisi >= 2 || (ilSayisi >= 1 && /\b(yukleme|yuklemeli|cikisli)\b/.test(sade));
}

/**
 * Şoförün kendi boş aracına yük aradığı ilanlar ("Ankara'da boş tırım var İzmir'e yük arıyorum").
 * Komisyoncu listelerinin altındaki "boş araçlarınız için arayın" imzasını vurmamak için >=3 rotalı listelerde çalışmaz.
 */
const BOS_ARAC_SOFOR_KALIP =
  /\b(yuk ariyorum|yuk araniyor|yuk bakiyorum|yuk aramaktayim|bos aracim|bos tirim|bos kamyonum|aracim bos|tirim bos|kamyonum bos|bosum yuk|bos arac var(?! mi)|bos tir var(?! mi)|yuk degerlendirilir)\b/;

export function bosAracYukAriyorMu(metin: string): boolean {
  const sade = sadelestir(metin);
  if (!BOS_ARAC_SOFOR_KALIP.test(sade)) return false;
  if (/\b(yukumuz var|yukleme yapilacak|arac araniyor|tir araniyor|kamyon araniyor|arac lazim|tir lazim|diyen|arasin|arayin|varsa)\b/.test(sade)) {
    return false;
  }
  return rotaSatirSayisi(metin) < 3;
}

/**
 * Türkiye GSM cep + kurumsal sabit/0850 telefon kalıbı:
 * - Başında +90, 0090, 0, parantez "(532)" veya doğrudan "532 123 45 67", OCR geniş boşluklu "0532   123  45  67",
 *   "/" ayırıcılı "0532/123/45/67", emoji rakamlı "0️⃣5️⃣3️⃣2️⃣..." ve sabit hat/0850 ("0312...", "0216...", "0850...") yakalar.
 * - \n satır atlamaz, URL içindeki 10 haneli grup/gönderi ID'lerini yakalamaz.
 */
const GSM_HAM_KALIP =
  /(?<![\d/@=+#A-Za-z])(?:(?:\+|00)?90[ \t.\-()/]{0,4}|0[ \t.\-()/]{0,3})?\(?0?(?:50[156789]|51[06]|53\d|54\d|55[1-9]|561)\)?(?:[ \t.\-/]{0,4}\d){7}(?![\d/@A-Za-z])/g;
const SABIT_HAT_KALIP =
  /(?<![\d/@=+#A-Za-z])(?:(?:\+|00)?90[ \t.\-()/]{0,4}|0[ \t.\-()/]{0,2})\(?(?:2[1-8]\d|3[1-9]\d|4[1-8]\d|850)\)?(?:[ \t.\-/]{0,4}\d){7}(?![\d/@A-Za-z])/g;

function urlMaskeleTelefonKoru(metin: string): string {
  return metin
    .replace(/[\uFE0E\uFE0F\u20E3\u200B-\u200F\uFEFF]/g, "")
    .replace(/https?:\/\/(?:wa\.me|api\.whatsapp\.com\/send\?[^\s]*?phone=)\/?(\+?90\d{10})/gi, " $1 ")
    .replace(/tel:(\+?90\d{10}|0?[23458]\d{9})/gi, " $1 ")
    .replace(/https?:\/\/\S+/gi, " ");
}

/** 05xxxxxxxxx veya 02xx/03xx/04xx/0850xxxxxxx biçimine çevir; geçerli Türkiye numarası değilse null. */
export function cepTelefonNormalize(ham: string | null | undefined): string | null {
  if (!ham) return null;
  let r = ham.replace(/[\uFE0E\uFE0F\u20E3]/g, "").replace(/\D/g, "");
  if (r.length === 14 && r.startsWith("0090")) r = `0${r.slice(4)}`;
  else if (r.length === 13 && r.startsWith("090")) r = `0${r.slice(3)}`;
  else if (r.length === 12 && r.startsWith("90")) r = `0${r.slice(2)}`;
  else if (r.length === 10 && /^[58]/.test(r)) r = `0${r}`;
  if (r.length >= 11 && r.startsWith("05")) {
    const aday = r.slice(0, 11);
    if (/^0(50[156789]|51[06]|53\d|54\d|55[1-9]|561)\d{7}$/.test(aday)) return aday;
  }
  if (r.length === 11 && /^0(2[1-8]\d|3[1-9]\d|4[1-8]\d|850)\d{7}$/.test(r)) {
    return r;
  }
  return null;
}

/** Metindeki tüm geçerli Türkiye GSM + kurumsal sabit/0850 telefonlarını 0xxxxxxxxxx biçiminde çıkarır. */
export function cepTelefonlariCikar(metin: string): string[] {
  if (!metin) return [];
  const temiz = urlMaskeleTelefonKoru(metin);
  const gsm = temiz.match(GSM_HAM_KALIP) || [];
  const sabit = temiz.match(SABIT_HAT_KALIP) || [];
  const sonuc = new Set<string>();
  for (const ham of [...gsm, ...sabit]) {
    const norm = cepTelefonNormalize(ham);
    if (norm) sonuc.add(norm);
  }
  return [...sonuc];
}

/** İlan sinyali: rota / fiyat / telefon / araç tipi (Türkçe büyük İ/Ç/Ş sorunsuz çalışsın diye sade metin de kontrol edilir). */
const ROTA_ISARETI =
  /[→➡➜—–▶►👉\->]|(\/\s*[A-ZÇĞİÖŞÜa-zçğıöşü]{2,})/u;
const ROTA_SADE_ISARETI =
  /\b(den|dan|ten|tan|nereye|nereden|yukleme|yuklemeli|yukler|yuklenir|sarar|cikis|cikisli|iner|indirir|indirme|bosaltir|teslim|bosaltma|varis)\b/;
const FIYAT_ISARETI =
  /(\d{3,})\s*(\+|tl|₺|kdv)|(\/\s*ton)|(\b(komple|navlun|bin)\b)/i;
const ARAC_SADE_ISARETI =
  /\b(tenteli|tente|kapali|acik|frigo|damper\w*|lowbed|kamyon|kamyonet|tir|dorse|sal|kirkayak|13\s*60|1360|palet|ton|tonaj)\b/;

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
  return cepTelefonlariCikar(metin).sort();
}

/**
 * Yem ilan: uygulama satmak için otomatik üretilen sahte listeler (21.11'de listedeki
 * ilanların ~%40'ı). Hep aynı kalıp: "Bugün için nakliye görevi / Bugünkü taşıma görevi /
 * Bugün yapılacak sevkiyat", Türkiye'nin her yerinden 8–10 rota ve araç olarak tüm tiplerin
 * sayıldığı "Kapalı/Tenteli/Yüksek Yan/Açık/Frigo/Damperli". Gerçek yükçü böyle yazmaz.
 */
const YEM_ARAC = "(kapali|tenteli|acik|frigo|damperli|yuksek yan)";
/** Sahte yem ilan kalıbı: "yuksek yan" içeren veya art arda 5+ araç tipi sayan şablonlar (gerçek 4 sütunlu tabloyu vurmasın). */
const YEM_ARAC_LISTESI = new RegExp(`(^|\\s)yuksek yan ${YEM_ARAC}|(${YEM_ARAC} ){4,}${YEM_ARAC}`);
const YEM_BASLIK =
  /(^|\s)((bugun(ku)?|gunun|gunluk)( icin)? (nakliye|tasima|sevkiyat|lojistik) gorevi|bugun (yapilacak|planlanan) (sevkiyat|tasima|nakliye))/;
const YEM_CUMLE =
  /surucu arkadaslar lutfen bana whatsapp|mesaj icin whatsapp kullanabilirsiniz|bana whatsapp tan mesaj atabilir misiniz/;
/** Aynı şebekenin sıralı aldığı hat blokları (21.11 ölçümü). */
const YEM_NUMARA = /(^|\D)0?(5015972\d{3}|555897\d{4}|555898\d{4}|535732\d{4}|536032\d{4}|501600\d{4}|501624\d{4}|506353\d{4})(\D|$)/;

export function yemIlanMi(sade: string): boolean {
  const s = sade.trim();
  if (YEM_ARAC_LISTESI.test(s) || YEM_BASLIK.test(s) || YEM_CUMLE.test(s)) return true;
  if (/^tasima yuku 0?5\d{9}/.test(s)) return true;
  // Link sitesi listeleri (kamyoon, haulika): yük sahibinin telefonu yok, numara kanalın kendi numarası
  if (/\b(kamyoon|haulika)\b/.test(s) || /yukun linkine dokun/.test(s)) return true;
  // Kendi sitesini / uygulamasını tanıtan yük siteleri (reklam): ilan değil, uygulama ünlendirme
  if (/\b(herisburda|yukyolda|getirnakliye|yoldasyolda|yoldas uygulamasi|seyirgo|yukdash|yukvar|lapturk)\b/.test(s)) return true;
  if (/\b(uygulamay?i indir|uygulamamizi indir|mobil uygulama|play google com|apps apple com|google play|app store)\b/.test(s)) return true;
  return YEM_NUMARA.test(s.replace(/(\d)\s(?=\d)/g, "$1"));
}

function spamMi(hamMetin: string, sade: string): boolean {
  if (yemIlanMi(sade)) return true;
  if (bosAracYukAriyorMu(hamMetin)) return true;
  if (SPAM_KALIPLARI.some((k) => spamKalipVarMi(sade, k))) return true;
  return YUMUSAK_SPAM.some((k) => spamKalipVarMi(sade, k)) && !gucluYukMu(sade);
}

/** Rota / fiyat / telefon / araç — ilan sinyali (keşif + budama paylaşır). */
export function ilanSinyaliVarMi(metin: string): boolean {
  const sade = sadelestir(metin);
  return (
    ROTA_ISARETI.test(metin) ||
    ROTA_SADE_ISARETI.test(sade) ||
    FIYAT_ISARETI.test(metin) ||
    telefonVarMi(metin) ||
    ARAC_SADE_ISARETI.test(sade)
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
  const telefonVar = telefonVarMi(ham);
  const sade = sadelestir(ham);

  // Spam önce — kısa eskort/hizmet reklamı IL_YOK/KISA'ya düşmesin
  if (spamMi(ham, sade)) return "SPAM";

  if (ham.length > 8000) return "KISA";
  // Telefon VEYA rota/fiyat/araç sinyali varsa kısa olsa da kuyruğa
  if (ham.length < KISA_ESIK && !telefonVar && !ilanSinyaliVarMi(ham)) {
    return "KISA";
  }

  // Yurt dışı (Romanya, Bulgaristan, Rusya, Irak, yabancı bayrak vb.) ilanlar AI'ye hiç gitmeden elenir!
  if (
    /[\u{1F1E6}-\u{1F1FF}]{2}/gu.test(ham.replace(/🇹🇷/gu, "")) ||
    /(?:^|[\s:*\-(\[])(?:ʀᴏ|ʙɢ|ʀᴜ|ɢᴇ|ᴀᴢ|ɪǫ|ɪʀ|ꜱʏ|ᴅᴇ|ɢʀ|ᴜᴀ|ᴘʟ|ʜᴜ|ʀꜱ)/u.test(ham) ||
    /\b(yurt ?disi|ihracat|ithalat|tir karnesi|romanya|sibiu|bukres|bulgaristan|plovdiv|sofya|yambol|varna|rusya|krasnodar|moskova|rostov|gurcistan|tiflis|batum|azerbaycan|baku|nahcivan|irak|erbil|zaho|duhok|iran|tahran|tebriz|suriye|halep|almanya|italya|hollanda|polonya|macaristan|sirbistan|yunanistan|selanik|ukrayna|kazakistan|ozbekistan|turkmenistan|kibris|kktc|lefkosa|girne|gazimagusa|roromanya|rosibiu|bgplovdiv|bgyambol|rurusya|rukrasnodar)\b/.test(
      sade
    )
  ) {
    // Yalnız mesajda "----" bloklarının tümü yurt dışıysa veya temiz çift illi yurt içi rota satırı yoksa hemen ele!
    const bloklar = ham.split(/\n\s*(?:[-_=*]{4,})\s*\n/).map((b) => b.trim()).filter(Boolean);
    const yurtIciCiftIlSatirVar =
      bloklar.length < 2 &&
      ham
        .split(/\r?\n/)
        .some(
          (l) =>
            !/[\u{1F1E6}-\u{1F1FF}]{2}/gu.test(l.replace(/🇹🇷/gu, "")) &&
            !/\b(romanya|sibiu|bulgaristan|plovdiv|yambol|rusya|krasnodar|moskova|gurcistan|tiflis|batum|azerbaycan|baku|irak|erbil|zaho|iran|tahran|suriye|almanya|yunanistan|ukrayna|kazakistan|ozbekistan|turkmenistan|kibris|kktc)\b/.test(
              sadelestir(l)
            ) &&
            new Set(illeriBul(l)).size >= 2
        );
    if (!yurtIciCiftIlSatirVar) {
      return "BOLGE_DISI";
    }
  }

  const iller = illeriBul(ham);
  const sinyal = ilanSinyaliVarMi(ham);

  if (iller.length === 0) {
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
 * Pipe (|) ise yalnız tüm dilimler >=4 karakterse alt satıra bölünür.
 * 4-5 harfli şehir satırları ("VAN", "BOLU", "BURSA", "KONYA", "GEBZE") silinmez!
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
    // Yalnız her dilimi kendi başına çift illi ayrı rota olan satırları ("ANKARA-BURSA TIR | KONYA-İZMİR TIR") alt satıra böl;
    // aksi halde tablo sütunlarını ("ANKARA | İZMİR | 13.60 TIR | 24 TON" veya "BOLU | ANKARA 13.60 TIR") aynı satırda tut!
    if (
      dilimler.length >= 2 &&
      dilimler.every((d) => d.length >= 6 && new Set(illeriBul(d)).size >= 2)
    ) {
      parcalar.push(...dilimler);
    } else if (dilimler.length >= 3) {
      parcalar.push(dilimler.join(" - "));
    } else {
      parcalar.push(ham);
    }
  }
  return parcalar
    .map((s) => s.trim())
    .filter((s) => !/^chatbridge\.tr$/i.test(s))
    .filter((s) => s.length >= 6 || (s.length >= 3 && illeriBul(s).length > 0));
}

/** "ANKARA YÜKLEME" / "GEBZE+TUZLA YÜKLER" / "çıkışlı" / "yüklemeli" — yükleme sinyali. */
const YUKLEME_KALIP = /\b(yukleme|yuklemeli|yukler|yuklenir|yuklenecek|cikisli|cikis|sarar|sarim)\b/;
/** "ADANA SARIÇAM İNDİRİR" / "boşaltır" / "iner" / "teslim" — boşaltma/varış sinyali. */
const INDIRME_KALIP =
  /\b(iner|indirir|indirme|indirilecek|indir|bosaltir|bosaltma|bosaltmali|bosaltilacak|teslim|teslimat)\b/;

export function yuklemeIfadesiVarMi(metin: string): boolean {
  return YUKLEME_KALIP.test(sadelestir(metin));
}

export function indirmeIfadesiVarMi(metin: string): boolean {
  return INDIRME_KALIP.test(sadelestir(metin));
}

/**
 * Tek veya çok noktalı ortak yükleme başlığı ("ANKARA YÜKLEME", "GEBZE+TUZLA YÜKLEME",
 * "TUZLA+ŞEKERPINAR YÜKLER", "DÜZCE YÜKLEMELİ 13.60 TIR").
 * Bu satırlardaki tüm yerler YÜKLEME noktasıdır; kendi içinde A→B rotası değildir!
 */
export function cokluYuklemeBasligiMi(satir: string): boolean {
  if (!yuklemeIfadesiVarMi(satir) || indirmeIfadesiVarMi(satir)) return false;
  const farkliIller = new Set(illeriBul(satir));
  if (farkliIller.size === 0) return false;
  if (farkliIller.size === 1) return true;
  if (/[→➡➜▶►👉]|->|=>/u.test(satir)) return false;
  // 2+ il varsa: "+" / "&" ile birleştirilmişse ("GEBZE+TUZLA YÜKLEME", "TUZLA+ŞEKERPINAR YÜKLER") kesin çoklu yükleme;
  // "-" varsa ("ANKARA - İSTANBUL BUGÜN YÜKLEME") gerçek A-B rotasıdır, başlık sayılmaz.
  if (/[+&]/.test(satir)) return true;
  const sade = sadelestir(satir);
  const tireliRota = /[-–—]/.test(satir.replace(/\b\d+\s*-\s*\d+\b/g, ""));
  if (tireliRota || /\b(bugun|bu gun|yarin|hemen|acil)\s+yukleme\b/.test(sade)) return false;
  return true;
}

/** Telefon kontrolü — kurtarma / kayıt felsefesi için. */
export function telefonVarMi(metin: string): boolean {
  return cepTelefonlariCikar(metin).length > 0;
}

/**
 * Rota satırı gibi görünenler. Bunlar satır hash ile tekrar kontrol edilir.
 * Başlık / telefon / firma satırları bağlam olarak her zaman korunur.
 */
export function rotaSatiriMi(satir: string): boolean {
  const sade = sadelestir(satir);
  if (sade.length < 5) return false;
  const iller = illeriBul(satir);
  // "DÜZCE YÜKLEMELİ 13.60 TIR", "GEBZE+TUZLA YÜKLEME", "TUZLA+ŞEKERPINAR YÜKLER" gibi ortak yükleme başlıkları
  // rota satırı DEĞİL, ortak çıkış bağlamıdır (aksi halde Gebze→Tuzla sanılır veya satır tekrarında silinir!).
  if (cokluYuklemeBasligiMi(satir)) return false;
  // "ADANA SARIÇAM İNDİRİR" / "ÇORUM BOŞALTIR" gibi açık boşaltma satırları tek illi olsa da rota/varış satırıdır.
  if (iller.length >= 1 && indirmeIfadesiVarMi(satir) && !yuklemeIfadesiVarMi(satir)) return true;
  // Fiyat + yer veya ok işareti içeren satırlar rota adayıdır.
  if (FIYAT_ISARETI.test(satir) && iller.length > 0) return true;
  if (/[→➡➜▶►👉]/u.test(satir) && iller.length > 0) return true;
  // "VAN 2400+" gibi kısa fiyat satırları. Telefon (05xx...) yakalanmasın
  // diye sayı 3-4 hane ve satır sonunda (veya + ile) bitmeli.
  if (
    /^[A-ZÇĞİÖŞÜa-zçğıöşü.\s]{2,40}\s+(?!5)\d{3,4}\+?\s*$/i.test(satir.trim())
  ) {
    return illeriBul(satir).length > 0;
  }
  // Ortak çıkış listeleri: "EDREMİT TIR", "ADANA KAPALI TIR", "BURSA 24 PALET" (tek il + araç/tonaj/yük birimi)
  // → rota say ki DÜZCE YÜKLEMELİ + satır varış istisnası çalışsın.
  if (
    illeriBul(satir).length === 1 &&
    /\b(tir|tır|kamyon|kamyonet|dorse|tenteli|tente|kapali|acik|sal|damper\w*|lowbed|frigo|kirkayak|10\s*teker|13\s*60|1360|ton|komple|palet\w*|bigbag|rulo|sac|koli|parsiyel|kapak|adet)\b/i.test(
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

  // Önce metin bağlamını sınırla (ortak çıkış başlığı varsa il içeren satırları kesme!), ardından altta kalmış telefonları ZORUNLU ekle
  const ortakCikisVar = hamBaglam.some((b) => yuklemeIfadesiVarMi(b));
  const baglam = ortakCikisVar ? hamBaglam.slice(0, 18) : hamBaglam.slice(0, 8);
  for (const tel of cepTelefonlariCikar(metin)) {
    const son10 = tel.slice(-10);
    if (!baglam.some((b) => b.replace(/\D/g, "").includes(son10))) {
      baglam.push(`İrtibat: ${tel}`);
    }
  }

  return baglam.slice(0, ortakCikisVar ? 22 : 12);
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

  // "-----" ile ayrılmış kart bloklu mesajlarda ("YÜKLEME : X / BOŞALTMA : Y") blokları asla parçalayıp karıştırma!
  const bloklar = ham
    .split(/\n\s*(?:[-_=]{4,})\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);
  if (bloklar.length >= 2) {
    if (bloklar.length <= limit) return [ham];
    const teller = cepTelefonlariCikar(ham).map((t) => `İrtibat: ${t}`);
    const parcalar: string[] = [];
    for (let i = 0; i < bloklar.length; i += limit) {
      parcalar.push([...bloklar.slice(i, i + limit), ...teller].join("\n-----------------\n"));
    }
    return parcalar;
  }

  const satirlar = satirlaraBol(ham);
  if (satirlar.length === 0) return [ham];

  // Alt alta birden çok ayrı "YÜKLEME:" ve "BOŞALTMA:" satırı içeren mesajlarda yükleme/boşaltma eşleşmesi bozulmasın!
  const yuklemeAdet = satirlar.filter((s) => cokluYuklemeBasligiMi(s) || yuklemeIfadesiVarMi(s)).length;
  const indirmeAdet = satirlar.filter((s) => indirmeIfadesiVarMi(s)).length;
  if (yuklemeAdet >= 2 && indirmeAdet >= 2) {
    return [ham];
  }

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

function mesajRotaSatirHashleri(metin: string): { satir: string; hash: string; idx: number }[] {
  const satirlar = satirlaraBol(metin);
  if (satirlar.length === 0) return [];
  const mesajTel = telefonAnahtarlariCikar(metin).join(",");
  const baglamSatirlar = satirlar.filter((s) => !rotaSatiriMi(s));
  const baglamMetin = baglamSatirlar.join("\n");
  const varsayilanYukleme =
    baglamSatirlar
      .filter((s) => cokluYuklemeBasligiMi(s))
      .map((s) => [...new Set(illeriBul(s))].join("+"))
      .find(Boolean) ||
    illeriBul(baglamMetin)[0] ||
    "";

  let aktifYuklemeIl = "";
  const sonuc: { satir: string; hash: string; idx: number }[] = [];
  for (let i = 0; i < satirlar.length; i++) {
    const satir = satirlar[i]!;
    if (!rotaSatiriMi(satir)) {
      if (cokluYuklemeBasligiMi(satir) || yuklemeIfadesiVarMi(satir)) {
        const baslikIller = [...new Set(illeriBul(satir))].join("+");
        if (baslikIller) aktifYuklemeIl = baslikIller;
      }
      continue;
    }
    const satirTel = telefonAnahtarlariCikar(satir).join(",") || mesajTel;
    const satirIller = [...new Set(illeriBul(satir))];
    const baglamIl =
      satirIller.length < 2 || (aktifYuklemeIl && /[+&]/.test(satir) && !/[-–—>➡→▶►👉]/u.test(satir))
        ? aktifYuklemeIl || varsayilanYukleme
        : "";
    const ekBaglam = [satirTel, sadelestir(baglamIl)].filter(Boolean).join("|");
    sonuc.push({ satir, hash: satirHashUret(satir, ekBaglam), idx: i });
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
  const yeniIdxSet = new Set<number>();
  const rotaIdxSet = new Set<number>();
  const yeniHashler: string[] = [];
  let atlanan = 0;

  for (const { hash, idx } of rotaListesi) {
    rotaIdxSet.add(idx);
    if (bilinenHashler.has(hash)) {
      atlanan += 1;
      continue;
    }
    yeniIdxSet.add(idx);
    yeniHashler.push(hash);
  }

  // Hiç rota satırı yoksa (tek güzergahlı düz metin) tüm mesajı hash'le.
  if (yeniIdxSet.size === 0 && atlanan === 0) {
    const hash = metinHashUret(metin);
    if (bilinenHashler.has(hash)) {
      return { metin: "", yeniHashler: [], atlanan: 1 };
    }
    return { metin: metin.trim(), yeniHashler: [hash], atlanan: 0 };
  }

  if (yeniIdxSet.size === 0) {
    return { metin: "", yeniHashler: [], atlanan };
  }

  // Satırların orijinal alt-alta sırasını BOZMA ("GEBZE+TUZLA YÜKLEME" kendi varışlarının üstünde kalsın!)
  const korunanSatirlar: string[] = [];
  for (let i = 0; i < satirlar.length; i++) {
    if (rotaIdxSet.has(i) && !yeniIdxSet.has(i)) continue;
    const s = satirlar[i]!;
    if (korunanSatirlar.length > 0 && sadelestir(korunanSatirlar[korunanSatirlar.length - 1]!) === sadelestir(s)) {
      continue;
    }
    korunanSatirlar.push(s);
  }
  for (const tel of cepTelefonlariCikar(metin)) {
    const son10 = tel.slice(-10);
    if (!korunanSatirlar.some((b) => b.replace(/\D/g, "").includes(son10))) {
      korunanSatirlar.push(`İrtibat: ${tel}`);
    }
  }
  return {
    metin: korunanSatirlar.join("\n"),
    yeniHashler,
    atlanan,
  };
}
