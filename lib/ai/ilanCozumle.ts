import { AiHatasi, aiJson, aiSertDurdurma } from "@/lib/ai/istemci";
import { claudeAnahtariVar } from "@/lib/ai/claude";
import { NVIDIA_ILAN_MODELI, nvidiaAnahtariVar } from "@/lib/ai/nvidia";
import { anaPrisma } from "@/lib/prismaAna";
import { AI_MAX_CIKTI, AI_MAX_DENEME } from "@/lib/ai/modeller";
import { MODEL_HIZLI } from "@/lib/ai/modeller";
import {
  ILAN_LISTESI_SEMASI,
  MESAJ_ILAN_SEMASI,
  type IlanCikti,
  type MesajIlanCikti,
} from "@/lib/ai/semalar";
import {
  aracKoduBul,
  aracYerAdiMi,
  tirUzunlukMetre,
  type AracTipiKodu,
} from "@/lib/arac";
import { yaklasikKarayoluKm, VARIS_UZA_KM } from "@/lib/ilMesafe";
import { ilBul, illeriBul, sadelestir } from "@/lib/iller";
import { koridorTipiBelirle, type KoridorTipi } from "@/lib/koridor";
import { kopruGecisliMi } from "@/lib/istanbulYaka";
import {
  AI_MAX_ROTA_PARCA,
  bosAracYukAriyorMu,
  cepTelefonNormalize,
  cokluYuklemeBasligiMi,
  indirmeIfadesiVarMi,
  mesajiAiParcalarinaBol,
  rotaSatiriMi,
  rotaSatirSayisi,
  satirlaraBol,
  telefonVarMi,
  yuklemeIfadesiVarMi,
} from "@/lib/kaynaklar/onFiltre";
import { rotaAyniSatirdaMi } from "@/lib/kaynaklar/rotaDogrula";
import { acikYonBul, hamRotalariCikar, irtibatTelefonuBul, telefonlariCikar } from "@/lib/kaynaklar/onDedup";

/** Mesajda yurt dışı yer geçiyor mu (satırdan rota tamamlama yapılmaz). */
const YURT_DISI_METIN =
  /\b(erbil|zaho|zago|irak|habur|suriye|iran|bazargan|gurcistan|tiflis|batum|sarp|azerbaycan|baku|nahcivan|rusya|moskova|ukrayna|bulgaristan|kapikule|romanya|yunanistan|ipsala|almanya|kazakistan|ozbekistan|turkmenistan|yurt ?disi|yurtdisi)\b/;
import { guvenliKirp } from "@/lib/metin";
import { FIYAT_AKIL } from "@/lib/fiyatAkil";

/** Bir parti çağrısına en fazla bu kadar mesaj dilimi. */
const AI_MAX_MESAJ_PARCA = Number(process.env.AI_MAX_MESAJ_PARCA || 3);

const SISTEM = `Sen Türkiye'deki nakliye/yük ilanlarını okuyan bir asistansın.
Verilen metinde kaç tane yük ilanı varsa hepsini çıkar.

Kurallar:
- Sadece GERÇEK yük ilanlarını al (taşınacak yük var ve araç/tır aranıyor).
  "Selamün aleyküm ... yükümüz var / tır aranıyor / 13.60 araç arıyorum / araç lazım"
  diyen mesajlar GERÇEK YÜK İLANIDIR, listeye EKLE. Buna karşılık şoförün kendi boş
  aracına yük aradığı mesajlar ("boş aracım var", "boş tırım var", "yük arıyorum"),
  sohbet, reklam, ödeme şikayeti ilan değildir; onları listeye ekleme.
- YER ADI (SERT): Ham metinde AÇIKÇA geçmeyen hiçbir yer adı yazma.
  Emin değilsen null bırak. Uydurma. Kısaltmayı açma, ilçeyi ile çevirme,
  yazımı "düzeltme". Metinde "İst" yazıyorsa "İst", "Ostim" yazıyorsa
  "Ostim" yaz. Metinde "Kütahya Tunçbilek" varken "Kayseri Pınarbaşı"
  yazmak yasaktır.
- YER ADI DEĞİL: Araç tipi (kırkayak, damper, tenteli, frigo, lowbed,
  açık kasa, tır, dorse) ve firma/kişi adları varış veya çıkış OLAMAZ.
  "Çanakkale kırkayak" → nereye=null, aracTipi=kırkayak.
- "Ankara > Bolu", "Ankara-Bolu", "Ankaradan Boluya" gibi yazımların hepsi
  çıkış ve varış demektir.
- YÖN KURALI (SERT): "-dan / -den / -tan / -ten" eki alan veya yanında
  "yükleme / yükler / yüklemeli / sarar / çıkış / çıkışlı" yazan yer HER ZAMAN nereden
  (yükleme yeri); "-a / -e / -ya / -ye" eki alan veya yanında "iner / indirir / indirme /
  boşaltır / boşaltma / teslim" yazan yer HER ZAMAN nereye (boşaltma yeri) olur.
  Cümlede önce boşaltma sonra yükleme yazılsa veya yükleme satırı mesajın EN ALTINDA olsa bile
  ("ADANA SARIÇAM İNDİRİR ... TUZLA+ŞEKERPINAR YÜKLER", "İzmir'e Ankara'dan",
  "Bursa iner Konya yükler") eki/fiili takip et; "İNDİRİR / BOŞALTIR" yazan yeri ASLA nereden'e yazma!
- ÇOKLU YÜKLEME VE ÇOKLU BOŞALTMA ("+" İŞARETİ — SERT):
  * "GEBZE+TUZLA YÜKLEME", "TUZLA+ŞEKERPINAR YÜKLER" gibi yanında YÜKLEME/YÜKLER yazan
    satırdaki TÜM yerler yükleme noktasıdır: nereden="Gebze + Tuzla" (veya "Tuzla + Şekerpınar").
    Bu satırı ASLA kendi içinde "Gebze → Tuzla" veya "Tuzla → Şekerpınar" rotası sanma!
    Boşaltma yerleri altındaki veya üstündeki diğer satırlardadır ("ÇORUM KAPALI TIR" → nereye="Çorum").
  * Ortak yükleme başlığı altında "AKSARAY+MERSİN KAPALI TIR" gibi "+" ile birden çok boşaltma yeri
    yazılmışsa, nereden ortak yükleme başlığıdır ("Gebze + Tuzla"), nereye="Aksaray + Mersin" olur;
    ASLA "Aksaray → Mersin" yapma!
- KÜÇÜK ARAÇ VE PARÇA YÜK YASAĞI (SERT): Sadece TIR / DORSE (13.60, tenteli, kapalı tır,
  açık/sal dorse, frigo, damper, lowbed) yüklerini çıkar. Kamyonet, panelvan, pikap, açık/kapalı Isuzu,
  Transit, Sprinter, Ducato, Daily, Canter, 6 teker, 8 teker, 10 teker (on teker), kırkayak ve
  1–15 paletlik küçük araç / parça yüklerini ASLA listeye ekleme.
- SATIR KURALI: Tek yük anlatan mesajda alt alta yazılmış Yükleme ve Boşaltma
  satırlarını birleştir ("Yükleme: Ankara" / "Boşaltma: Bursa" → Ankara→Bursa).
  Ancak ÇOK GÜZERGAHLI listelerde farklı satırlardaki şehirleri birbirine karıştırma.
- YÜKLEME İLANI: "ANKARA YÜKLEME", "GEBZE YÜKLEMELİ", "çıkışlı" =
  çıkış o il. Başlığın altında veya aynı satırda gidilecek yerler
  (şehir, ilçe, semt) yazıyorsa her biri AYRI ilan ve nereye o yer.
  Hiç varış yazmıyorsa nereye=null. Bunları atlama; telefon varsa
  özellikle yaz.
- ÇOK GÜZERGAHLI MESAJ: Bir mesajda birden çok güzergah listelenmiş olabilir
  ("ÇAN'DAN: VAN 2400+, KONYA 850+, MERSİN 1100+"). Her satırı AYRI ilan yap.
  Ortak çıkış yerini (başlık satırı) hepsine uygula ama bir satırın varışını
  veya fiyatını ASLA başka satıra taşıma. "İlk N rota" diye kesme — hepsini çıkar.
- ORTAK BAĞLAM: Mesaj başındaki (veya "ortaktır" notunun üstündeki) firma,
  telefon ve tarih TÜM güzergah ilanlarına kopyalanır. Parça metninde
  telefon bir kez geçiyorsa listedeki her ilana yaz.
- FİRMA vs KİŞİ: firmaAdi alanına ŞİRKET adı yaz (… Lojistik, … Nakliyat,
  Ltd, A.Ş). Kişi adı (Ulviye, Mehmet, Ali Usta) firmaAdi'ye yazma —
  ilgiliKisi alanına yaz. İkisi de varsa ikisini de doldur.
- FİYAT TÜRÜ: ton mu komple mi ayırt et. "ton", "/ton", "TL/ton" veya
  X+KDV liste formatı ("VAN 2400+KDV", "900+KDV") → TON_BASI. "komple",
  "navlun", "toplam" ile verilen tek büyük tutar → KOMPLE.
  Anlaşılmıyorsa ucretTl null ve ucretTuru BELIRSIZ.
- FİYAT ZORUNLU İŞARET: Metinde TL, ₺, bin, navlun, USD, EUR, KDV yoksa
  fiyat YOKTUR — ucretTl=null, ucretTuru=BELIRSIZ. Sadece çıplak sayı
  fiyat sayılmaz.
- "13.60 tır", "13,60 TIR", "1360 dorse" = 13,60 METRE standart tenteli
  dorse. ARAÇ özelliği — ASLA ucretTl'ye yazma. aracTipi=tenteli.
- Ücret "8500 TL", "8.500 TL", "8500tl", "900+KDV" gibi; sadece sayıyı ver
  (Türkçe binlik: 13.600 TL = 13600). Ton başı genelde 200–5000 TL;
  komple navlun genelde 2000–150000 TL. Ücret yoksa null bırak.
- tonaj: yükün ton cinsinden ağırlığı ("24 ton" -> 24). "3 TİR", "10 araç"
  gibi ifadeler ARAÇ ADEDİDİR, tonaj değildir; onları tonaja yazma.
- aracTipi: metinde geçen araç türünü yaz (damper, tenteli, frigo…).
- Telefonu sadece rakam olarak ver (05321234567).
- TELEFON ÖNCELİĞİ (SERT): Metinde "İRT", "İRTİBAT", "İLETİŞİM", "TEL:"
  ile yazılan numarayı telefon alanına yaz. Bu, mesajı atan kişinin
  numarası değil — yük sahibinin / irtibatın numarasıdır. İRT varsa
  onu kullan; yoksa metindeki diğer telefonu yaz.
- Uydurma bilgi ekleme; yoksa null bırak.
- guvenSkoru: çıkış, varış (veya açık yükleme ili) ve telefon net ise fiyat/tonaj yazmasa bile 75-95 ver; şüpheliyse 45-70, zayıfsa 0-39.`;

export type CozulmusIlan = {
  firmaAdi: string | null;
  ilgiliKisi: string | null;
  telefon: string | null;
  nereden: string | null;
  nereye: string | null;
  cikisIl: string | null;
  varisIl: string | null;
  yuklemeTarihi: Date | null;
  ucret: number | null; // kuruş — komple navlun
  fiyatTon: number | null; // kuruş — ton başı
  fiyatBelirsiz: boolean;
  tonaj: number | null;
  aracTipi: string | null;
  aracTipiKod: AracTipiKodu | null;
  /** Tenteli dorse uzunluğu (metre), örn. 13.6 — fiyat değil. */
  aracUzunluk: number | null;
  /** TAM | VARIS | CIKIS | DISI — kayıt katmanında set edilir. */
  koridorTipi: KoridorTipi | null;
  yukTipi: string | null;
  guvenSkoru: number;
};

/** Fiyat kabulü için para işareti (yoksa fiyat belirsiz). */
const PARA_ISARETI =
  /(?:\bTL\b|₺|\bTRY\b|\bUSD\b|\$|\bEUR\b|€|\bbin\b|\bnavlun\b|\bKDV\b)/i;

export function fiyatParaIsaretiVarMi(metin: string | null | undefined): boolean {
  return Boolean(metin && PARA_ISARETI.test(metin));
}

/** Kayda alma alt sınırı — panel SUPHE_SINIRI (50) ile karıştırma. */
export const GUVEN_MIN_KAYIT = 15;

/** AI → kayıt funnel sayaçları (kör kayıp yok). */
export type CozumEleSayac = {
  aiCevapBos: number;
  rotaYok: number;
  guvenDusuk: number;
  satirEle: number;
  bolgeElenen: number;
  /** Sadece çıkış koridorda — kaydedilmedi, sayıldı. */
  cikisSay: number;
  /** Numara yok — listeye alınmaz. */
  telefonYok: number;
  modelCikti: number;
};

export function bosCozumEle(): CozumEleSayac {
  return {
    aiCevapBos: 0,
    rotaYok: 0,
    guvenDusuk: 0,
    satirEle: 0,
    bolgeElenen: 0,
    cikisSay: 0,
    telefonYok: 0,
    modelCikti: 0,
  };
}

export function cozumEleTopla(
  a: CozumEleSayac,
  b: CozumEleSayac
): CozumEleSayac {
  return {
    aiCevapBos: a.aiCevapBos + b.aiCevapBos,
    rotaYok: a.rotaYok + b.rotaYok,
    guvenDusuk: a.guvenDusuk + b.guvenDusuk,
    satirEle: a.satirEle + b.satirEle,
    bolgeElenen: a.bolgeElenen + b.bolgeElenen,
    cikisSay: a.cikisSay + b.cikisSay,
    telefonYok: a.telefonYok + b.telefonYok,
    modelCikti: a.modelCikti + b.modelCikti,
  };
}

// Fiyat akıl sınırları ayrı dosyada (istemci bileşenleri AI kodunu çekmesin); davranış aynı
export { FIYAT_AKIL, fiyatAkliDisiMi } from "@/lib/fiyatAkil";

function telefonTemizle(ham: string | null): string | null {
  return cepTelefonNormalize(ham);
}

function tarihCevir(ham: string | null): Date | null {
  if (!ham || !/^\d{4}-\d{2}-\d{2}$/.test(ham)) return null;
  const t = new Date(`${ham}T00:00:00`);
  if (Number.isNaN(t.getTime())) return null;

  // Geçmiş yıla ya da çok uzağa düşen tarihleri kabul etme.
  const bugun = new Date();
  const altSinir = new Date(bugun.getFullYear(), bugun.getMonth() - 1, 1);
  const ustSinir = new Date(bugun.getFullYear() + 1, bugun.getMonth(), 1);
  if (t < altSinir || t > ustSinir) return null;
  return t;
}

function ucretKurusaCevir(tl: number | null): number | null {
  if (tl === null || !Number.isFinite(tl) || tl <= 0) return null;
  // Anlamsız uçları ele (1 TL altı / 5 milyon TL üstü).
  if (tl < 1 || tl > 5_000_000) return null;
  return Math.round(tl * 100);
}

function tonajTemizle(ham: number | null): number | null {
  if (ham === null || !Number.isFinite(ham)) return null;
  const ton = Math.round(ham);
  // 50 tonun üstü ve 1 tonun altı yük ilanı değil, yanlış okumadır.
  return ton >= 1 && ton <= 50 ? ton : null;
}

type HamIlan = IlanCikti["ilanlar"][number];

const KACIS = /[.*+?^${}()|[\]\\]/g;

/** Doğrulama için ham metinden bir kez çıkarılan bilgiler. */
export type MetinBaglami = { ham: string; sade: string; iller: Set<string> };

/**
 * Mesajda yalnız bu ilanın iki ili geçiyorsa çıkış/varış karışamaz: rota iki
 * satıra bölünmüş olsa da ("HATAY ALTINÖZÜ YÜKLER" / "📍URLA") aynı ilandır.
 * Satır kuralı yalnız çok rotalı listelerde yanlış eşleşmeyi önlemek içindir.
 */
function yalnizBuRota(ilan: { cikisIl: string | null; varisIl: string | null }, baglam: MetinBaglami): boolean {
  if (!ilan.cikisIl || !ilan.varisIl) return false;
  const kalan = [...baglam.iller].filter((il) => il !== ilan.cikisIl && il !== ilan.varisIl);
  return kalan.length === 0;
}

/**
 * Tek çıkışlı liste: model aynı mesajdan en az iki ilan çıkardı ve hepsinin çıkış
 * ili aynı ("KONYA YÜKLER" başlığı altında Bursa / Çorum varışları). Çıkış tek
 * olduğundan varışlarla yanlış eşleşme olamaz; satır kuralı güveni düşürmez.
 */
function tekCikisliListe(neredenler: (string | null | undefined)[]): boolean {
  if (neredenler.length < 2) return false;
  const iller = new Set(neredenler.map((n) => ilBul(n ?? null)));
  return iller.size === 1 && !iller.has(null);
}

export function baglamCikar(hamMetin: string): MetinBaglami {
  return {
    ham: hamMetin,
    sade: sadelestir(hamMetin),
    iller: new Set(illeriBul(hamMetin)),
  };
}

/**
 * Model bazen metinde hiç geçmeyen şehir uyduruyor. Yer adı ham metinde
 * ya birebir geçmeli ya da metinde geçen bir ilçenin ili olmalı; aksi
 * hâlde uydurmadır ve kullanıcı olmayan bir yüke telefon açar.
 */
function yerMetindeVarMi(yer: string | null, baglam: MetinBaglami): boolean {
  if (!yer) return true;
  const sade = sadelestir(yer);
  if (!sade) return false;

  // "Bolu" -> "boluya" kabul, "sabolu" değil.
  if (new RegExp(`(^|\\s)${sade.replace(KACIS, "\\$&")}`).test(baglam.sade)) {
    return true;
  }

  // Metinde "Gebze" yazıp model "Kocaeli" demişse bu uydurma değildir.
  const il = ilBul(yer);
  return il !== null && baglam.iller.has(il);
}

/** Yer adı: hamda geçmeli, araç/firma kelimesi olmamalı, il/ilçeye çözülmeli. */
function yerGecerliMi(yer: string | null, baglam: MetinBaglami): boolean {
  if (!yer) return true;
  if (aracYerAdiMi(yer)) return false;
  if (!yerMetindeVarMi(yer, baglam)) return false;
  // "Sahınler", "Ulviye" gibi çözülemeyen adlar yer sayılmaz.
  return ilBul(yer) !== null;
}

function kisiAdiMi(ad: string | null): boolean {
  if (!ad) return false;
  const s = ad.trim();
  if (!s) return false;
  const sade = sadelestir(s);
  // Şirket ipuçları
  if (
    /\b(lojistik|nakliyat|nakliye|ltd|lts|a\.?s\.?|as\b|tic|san|trans|transport|kargo)\b/.test(
      sade
    )
  ) {
    return false;
  }
  // Tek kelime / iki kısa kelime → kişi adı adayı
  const parca = s.split(/\s+/);
  return parca.length <= 2 && s.length <= 28;
}

function ilaniNormalize(
  i: HamIlan,
  baglam: MetinBaglami,
  anaUs: string | null = null,
  koridor: Set<string> | null = null
): CozulmusIlan {
  let nereden = i.nereden?.trim() || null;
  let nereye = i.nereye?.trim() || null;
  let skor = Math.max(0, Math.min(100, Math.round(i.guvenSkoru ?? 0)));

  // Model bir ucu boş bıraktıysa ve mesajda yalnız iki il geçiyorsa eksik uç diğer ildir
  // (24.11: "BOZÜYÜK - İSTANBUL ESENYURT kapalı 13,60" için varış boş döndü, ilan elendi).
  if (baglam.iller.size === 2 && Boolean(nereden) !== Boolean(nereye)) {
    const bilinen = ilBul(nereden || nereye);
    const diger = [...baglam.iller].find((il) => il !== bilinen);
    // Yalnız TEK yüklü mesajda: iki il aynı satırdaysa ("BOZÜYÜK - İSTANBUL") ya da mesajda il geçen
    // tam iki satır varsa (yükleme / indirme alt alta). Yurt dışı yer geçiyorsa hiç tamamlanmaz:
    // 27.11'de "Dilovası - Zaho / Ankara - Erbil" mesajından "Ankara → Kocaeli" uyduruldu.
    const satirlar = baglam.ham.split(/\n+/).map((l) => new Set(illeriBul(l)));
    const ilSatirlari = satirlar.filter((k) => k.size > 0);
    const ayniSatir = satirlar.some((k) => k.size === 2);
    const tekYuk = ayniSatir ? ilSatirlari.length === 1 : ilSatirlari.length === 2;
    const yurtDisi =
      /\b(erbil|zaho|zago|irak|habur|suriye|iran|bazargan|gurcistan|tiflis|batum|sarp|azerbaycan|baku|nahcivan|rusya|moskova|ukrayna|bulgaristan|kapikule|romanya|yunanistan|ipsala|almanya|avrupa|kazakistan|ozbekistan|turkmenistan|ihracat|ithalat|yurt ?disi|gumruk)\b/.test(
        baglam.sade
      ) || /[\u{1F1E6}-\u{1F1FF}]{2}/u.test(baglam.ham.replace(/🇹🇷/g, ""));
    if (bilinen && diger && baglam.iller.has(bilinen) && tekYuk && !yurtDisi) {
      if (!nereden) nereden = diger;
      else nereye = diger;
    }
  }

  if (!yerGecerliMi(nereden, baglam)) {
    nereden = null;
    skor = Math.min(skor, 35);
  }
  if (!yerGecerliMi(nereye, baglam)) {
    nereye = null;
    skor = Math.min(skor, 35);
  }

  // Çoklu yükleme başlığı ve "İNDİRİR / YÜKLER" ters eşleşme koruması:
  // 1) Model "TUZLA+ŞEKERPINAR YÜKLER" veya "GEBZE+TUZLA YÜKLEME" satırını kendi içinde nereden→nereye sandıysa düzelt.
  // 2) Model "ADANA SARIÇAM İNDİRİR" satırını nereden'e koyduysa nereye'ye taşı, nereden'i yükleme başlığından al.
  const tumSatirlar = satirlaraBol(baglam.ham);
  const yuklemeBasliklari = tumSatirlar.filter((s) => cokluYuklemeBasligiMi(s));
  const indirmeSatirlari = tumSatirlar.filter(
    (s) => indirmeIfadesiVarMi(s) && !yuklemeIfadesiVarMi(s) && illeriBul(s).length > 0
  );
  const satirIcerir = (satir: string, yer: string | null): boolean => {
    if (!yer) return false;
    const sYer = sadelestir(yer);
    const sSatir = sadelestir(satir);
    if (sYer && sSatir.includes(sYer)) return true;
    const il = ilBul(yer);
    return il !== null && illeriBul(satir).includes(il);
  };
  const baslikTemizYer = (satir: string): string =>
    satir
      .replace(/\b(bugün|bu\s*gün|yarın|hemen|acil|yükleme\w*|yükl\w*|çıkış\w*|sarar|sarım|kapalı|açık|tır|dorse|13[.,]?60)\b/giu, " ")
      .replace(/[🔥📍🚛🚚▪•●✅🔸]+/gu, " ")
      .replace(/\s*\+\s*/g, " + ")
      .replace(/\s+/g, " ")
      .trim();

  if (nereden && yuklemeBasliklari.length > 0) {
    const neredenSadeceIndirme =
      indirmeSatirlari.some((s) => satirIcerir(s, nereden)) &&
      !yuklemeBasliklari.some((s) => satirIcerir(s, nereden));
    if (neredenSadeceIndirme) {
      const yuklemeYeri = baslikTemizYer(yuklemeBasliklari[0]!) || illeriBul(yuklemeBasliklari[0]!)[0] || null;
      if (!nereye && yuklemeYeri) {
        nereye = nereden;
        nereden = yuklemeYeri;
      } else if (nereye && yuklemeBasliklari.some((s) => satirIcerir(s, nereye))) {
        [nereden, nereye] = [nereye, nereden];
      }
    }
  }

  if (nereden && nereye) {
    const ayniYuklemeBasligi = yuklemeBasliklari.find(
      (s) => satirIcerir(s, nereden) && satirIcerir(s, nereye)
    );
    const baskaRotaSatiriVar = tumSatirlar.some(
      (s) => !cokluYuklemeBasligiMi(s) && satirIcerir(s, nereden) && satirIcerir(s, nereye)
    );
    if (ayniYuklemeBasligi && !baskaRotaSatiriVar) {
      nereden = baslikTemizYer(ayniYuklemeBasligi) || `${nereden} + ${nereye}`;
      // Mesajda koridor içinde tek bir "İNDİRİR / BOŞALTIR" satırı varsa varış odur; yoksa varışsız çıkış olur.
      const uygunIndirme = indirmeSatirlari.filter((s) => {
        const iller = illeriBul(s);
        return iller.length > 0 && (!koridor || koridor.size === 0 || iller.every((il) => koridor.has(il)));
      });
      if (uygunIndirme.length === 1) {
        nereye =
          uygunIndirme[0]!
            .replace(/\b(iner|indirir|indirme\w*|boşalt\w*|teslim\w*|kapalı|açık|tır|dorse)\b/giu, " ")
            .replace(/[🔥📍🚛🚚▪•●✅🔸]+/gu, " ")
            .replace(/\s+/g, " ")
            .trim() || illeriBul(uygunIndirme[0]!)[0]!;
      } else {
        nereye = null;
      }
    }
  }

  let cikisIl = ilBul(nereden);
  let varisIl = ilBul(nereye);
  if (cikisIl && !baglam.iller.has(cikisIl) && !yerMetindeVarMi(cikisIl, baglam)) {
    cikisIl = null;
    skor = Math.min(skor, 35);
  }
  if (varisIl && !baglam.iller.has(varisIl) && !yerMetindeVarMi(varisIl, baglam)) {
    varisIl = null;
    skor = Math.min(skor, 35);
  }

  // Tek rotalı mesajda açık Türkçe ek/fiil yönü varsa ("İzmir'e Ankara'dan", "Bursa iner Konya yükler")
  // modelin ters çevirdiği nereden/nereye çiftini düzelt.
  if (cikisIl && varisIl && cikisIl !== varisIl && baglam.iller.size === 2) {
    const kesinYon = acikYonBul(baglam.ham);
    if (kesinYon && kesinYon.cikisIl === varisIl && kesinYon.varisIl === cikisIl) {
      [nereden, nereye] = [nereye, nereden];
      [cikisIl, varisIl] = [varisIl, cikisIl];
    }
  }

  const uzunluk =
    tirUzunlukMetre(baglam.ham) ||
    tirUzunlukMetre(`${i.aracTipi || ""} ${i.yukTipi || ""}`);

  let fiyatHam = ucretKurusaCevir(i.ucretTl);
  // Model 13.60 / 1360'ı fiyat sandıysa — tır uzunluğudur
  if (
    fiyatHam != null &&
    (fiyatHam === 1360 ||
      fiyatHam === 1460 ||
      Math.abs(fiyatHam / 100 - 13.6) < 0.001 ||
      Math.abs(fiyatHam / 100 - 14.6) < 0.001)
  ) {
    console.log(
      `[ilanCozumle] fiyat→uzunluk reddi ${i.ucretTl} (tır metre, navlun değil)`
    );
    fiyatHam = null;
  }
  // Para işareti yoksa fiyat yok
  if (fiyatHam != null && !fiyatParaIsaretiVarMi(baglam.ham)) {
    console.log(
      `[ilanCozumle] para işareti yok → fiyatBelirsiz (ucretTl=${i.ucretTl})`
    );
    fiyatHam = null;
  }
  const turHam = fiyatHam === null ? null : i.ucretTuru;

  let firmaAdi = i.firmaAdi?.trim() || null;
  let ilgiliKisi = i.ilgiliKisi?.trim() || null;
  // Model kişi adını firmaya yazdıysa ayır.
  if (firmaAdi && kisiAdiMi(firmaAdi) && !ilgiliKisi) {
    ilgiliKisi = firmaAdi;
    firmaAdi = null;
  }

  const aracTipi = i.aracTipi?.trim() || null;
  // Önce model alanı. Ham genelini SADECE kısa/tek-yük mesajlarda tara —
  // komisyoncu listesinde bir satır "damper/kırkayak" diye tüm
  // belirsiz rotaları araç_uyumsuz yapıyordu.
  let aracTipiKod = aracKoduBul(aracTipi);
  if (!aracTipiKod) {
    const rotaN = (baglam.sade.match(/\b(tir|tır|ton|kdv)\b/g) || []).length;
    const kisaTekYuk = baglam.sade.length < 500 && rotaN <= 3;
    if (kisaTekYuk) {
      aracTipiKod = aracKoduBul(baglam.sade);
    }
  }
  // 13.60 tır → TENTELI
  if (uzunluk != null && !aracTipiKod) {
    aracTipiKod = "TENTELI";
  }

  // Ana üsse uzak varış → düşük skor (Şüpheli); kayıt katmanı da eleyebilir.
  // Koridordaki varış (İzmir, Muğla, Hatay…) bilerek seçildi; cezalanmaz.
  if (anaUs && varisIl && !koridor?.has(varisIl)) {
    const km = yaklasikKarayoluKm(anaUs, varisIl);
    if (km !== null && km > VARIS_UZA_KM) {
      skor = Math.min(skor, 40);
    }
  }

  // İRT / irtibat satırı varsa paylaşanın değil onu kullan
  const irtibat = irtibatTelefonuBul(baglam.ham);
  // Model numarayı karıştırabilir/uydurabilir: metinde geçmeyen numara kullanılmaz.
  const modelTel = telefonTemizle(i.telefon);
  const metinRakam = baglam.ham.replace(/\D/g, "");
  const modelTelMetinde = modelTel !== null && metinRakam.includes(modelTel.slice(-10));
  const telefon =
    irtibat || (modelTelMetinde ? modelTel : telefonTemizle(telefonlariCikar(baglam.ham)[0] ?? null));

  // Fiyat akıl kontrolü
  let ucret: number | null = turHam === "KOMPLE" ? fiyatHam : null;
  let fiyatTon: number | null = turHam === "TON_BASI" ? fiyatHam : null;
  let fiyatBelirsiz = turHam === "BELIRSIZ" || turHam === null;
  if (ucret != null) {
    const tl = ucret / 100;
    if (tl < FIYAT_AKIL.kompleMin || tl > FIYAT_AKIL.kompleMax) {
      console.log(
        `[ilanCozumle] FIYAT_AKIL komple ${tl} TL → belirsiz (${FIYAT_AKIL.kompleMin}–${FIYAT_AKIL.kompleMax})`
      );
      ucret = null;
      fiyatBelirsiz = true;
    }
  }
  if (fiyatTon != null) {
    const tl = fiyatTon / 100;
    if (tl < FIYAT_AKIL.tonMin || tl > FIYAT_AKIL.tonMax) {
      console.log(
        `[ilanCozumle] FIYAT_AKIL ton ${tl} TL → belirsiz (${FIYAT_AKIL.tonMin}–${FIYAT_AKIL.tonMax})`
      );
      fiyatTon = null;
      fiyatBelirsiz = true;
    }
  }

  return {
    firmaAdi,
    ilgiliKisi,
    telefon,
    nereden,
    nereye,
    cikisIl,
    varisIl,
    yuklemeTarihi: tarihCevir(i.yuklemeTarihi),
    ucret,
    fiyatTon,
    fiyatBelirsiz,
    tonaj: tonajTemizle(i.tonaj),
    aracTipi:
      aracTipi ||
      (uzunluk != null ? `tenteli ${uzunluk}m` : null) ||
      (aracTipiKod ? aracTipiKod : null),
    aracTipiKod,
    aracUzunluk: uzunluk,
    koridorTipi: null,
    yukTipi: i.yukTipi?.trim() || null,
    guvenSkoru: skor,
  };
}

/**
 * Kayda alınacak mı?
 * İki uç VEYA (çıkış + telefon — varışsız yükleme).
 * Eşik: GUVEN_MIN_KAYIT (15). Panel bildirim/liste: SUPHE_SINIRI (50).
 */
function telefonuVar(telefon: string | null): boolean {
  return (telefon || "").replace(/\D/g, "").length >= 10;
}

function kullanilabilirMi(i: CozulmusIlan): boolean {
  if (i.guvenSkoru < GUVEN_MIN_KAYIT) return false;
  if (!telefonuVar(i.telefon)) return false;
  if (i.cikisIl && i.varisIl) return true;
  if (i.cikisIl) return true;
  return false;
}

function kullanilamazSebebi(
  i: CozulmusIlan
): "rotaYok" | "guvenDusuk" | "telefonYok" | null {
  if (i.guvenSkoru < GUVEN_MIN_KAYIT) return "guvenDusuk";
  if (!telefonuVar(i.telefon)) return "telefonYok";
  if (i.cikisIl && i.varisIl) return null;
  if (i.cikisIl) return null;
  return "rotaYok";
}

/** Aynı il çifti (ilçe→il sonrası) tek kalsın; özel kasa (DAMPER/FRIGO/LOWBED) standart tırı ezmesin. */
function rotaNormDedup(ilanlar: CozulmusIlan[]): CozulmusIlan[] {
  const map = new Map<string, CozulmusIlan>();
  for (const i of ilanlar) {
    if (!i.cikisIl) continue;
    const ozelKasa =
      i.aracTipiKod && ["DAMPER", "FRIGO", "LOWBED", "KAMYONET"].includes(i.aracTipiKod)
        ? `:${i.aracTipiKod}`
        : "";
    const k = `${i.telefon || ""}|${i.cikisIl}|${i.varisIl || "_"}${ozelKasa}`;
    const eski = map.get(k);
    if (!eski || i.guvenSkoru > eski.guvenSkoru) map.set(k, i);
  }
  return [...map.values()];
}

/**
 * Eksik rota yerine kurtar:
 * telefon + koridor ili + açık yükleme (varış belirtilmemiş) → varışsız CIKIS kaydı.
 * Not: varisIl doluysa (örn. Ankara→Erzurum) ASLA varışı silip uydurma varışsız kayda çevirmez!
 */
function yuklemeOlarakKurtar(
  ilan: CozulmusIlan,
  ham: string,
  koridor: Set<string>
): CozulmusIlan | null {
  if (ilan.varisIl) return null;
  if (bosAracYukAriyorMu(ham)) return null;
  if (!telefonVarMi(ham) && !ilan.telefon) return null;
  const cikis = ilan.cikisIl || ilBul(ilan.nereden);
  if (!cikis || !koridor.has(cikis)) return null;
  if (
    cikis === "İstanbul" &&
    kopruGecisliMi({ cikisIl: cikis, nereden: ilan.nereden, hamMetin: ham }, koridor)
  ) {
    return null;
  }
  // Tek rotalı/kısa mesajda koridor dışı il geçiyorsa ("KAYSERİ YÜKLEMELİ MALATYA" gibi),
  // varışsız yükleme diye uydurma kayda çevirme!
  if (
    koridor.size > 0 &&
    satirlaraBol(ham).length <= 3 &&
    illeriBul(ham).some((il) => !koridor.has(il))
  ) {
    return null;
  }
  const satirOk =
    yuklemeIfadesiVarMi(ham) ||
    yuklemeIfadesiVarMi(ilan.nereden || "");
  if (!satirOk) return null;
  return {
    ...ilan,
    cikisIl: cikis,
    nereden: ilan.nereden || cikis,
    varisIl: null,
    nereye: null,
    koridorTipi: "CIKIS",
    guvenSkoru: Math.min(Math.max(ilan.guvenSkoru, 45), 65),
    telefon: ilan.telefon,
  };
}

export type CozumFiltre = {
  /** Kayıt filtresi (çekirdek bölge). Yoksa prompt kapsamı kullanılır. */
  filtreIlleri?: string[];
  anaUs?: string | null;
  /** A/B test: varsayılan MODEL_HIZLI yerine bu model. */
  model?: string;
  /** AiCagri kaynak öneki (örn. ab.nano). */
  kaynakOnek?: string;
};

/** Ayar: ilan okuma modeli. "evren:<model>" → önce EVREN (ücretsiz), olmazsa nano. Boş → nano. */
export const ILAN_MODELI_ANAHTAR = "ai_ilan_modeli";
const EVREN_ZAMAN_ASIMI_MS = 30_000;
/** EVREN'de mesajlar tek tek gider; aynı anda en çok bu kadarı (gateway'i boğmasın). */
const EVREN_ESZAMANLI = 4;
/**
 * Gecikme tavanı: kuyrukta bu kadar dakikadan eski mesaj varsa EVREN denenmez,
 * doğrudan nano (kuyruk birikmesin; hedef: ilan en geç ~10 dk içinde listede).
 */
const EVREN_MAX_KUYRUK_DK = 7;
let kuyrukYasOnbellek: { dk: number; zaman: number } | null = null;

/** İşlenebilir (deneme hakkı olan) en eski bekleyen mesajın yaşı, dakika. */
async function kuyrukYasiDk(): Promise<number> {
  if (kuyrukYasOnbellek && Date.now() - kuyrukYasOnbellek.zaman < 20_000) return kuyrukYasOnbellek.dk;
  const e = await anaPrisma.hamMesaj
    .findFirst({ where: { islendi: false, denemeSayisi: { lt: AI_MAX_DENEME } }, orderBy: { createdAt: "asc" }, select: { createdAt: true } })
    .catch(() => null);
  const dk = e ? (Date.now() - e.createdAt.getTime()) / 60_000 : 0;
  kuyrukYasOnbellek = { dk, zaman: Date.now() };
  return dk;
}
let ilanModeliOnbellek: { deger: string | null; zaman: number } | null = null;
let claudeKaliciDevreDisi = false;
let claudeButceDolduGun: string | null = null;

function trGunStr(): string {
  return new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function ilanModeliOnbellekSifirla(): void {
  ilanModeliOnbellek = null;
}

async function ilanModeli(): Promise<string | null> {
  if (process.env.AI_ILAN_MODELI) return process.env.AI_ILAN_MODELI;
  if (ilanModeliOnbellek && Date.now() - ilanModeliOnbellek.zaman < 60_000) return ilanModeliOnbellek.deger;
  const k = await anaPrisma.ayar.findUnique({ where: { anahtar: ILAN_MODELI_ANAHTAR } }).catch(() => null);
  const ham = k?.deger?.trim() || null;
  // Claude bağlıyken OpenAI döneminden kalan eski "evren:gemma-4-31b" ayarı Claude'u ezmesin;
  // yalnız panelden açıkça "evren_zorla:" seçilirse EVREN öne geçer.
  let deger: string | null = ham;
  if (ham?.startsWith("evren:") && claudeAnahtariVar() && MODEL_HIZLI.startsWith("claude:")) {
    deger = null;
  } else if (ham?.startsWith("evren_zorla:")) {
    deger = `evren:${ham.slice("evren_zorla:".length)}`;
  }
  ilanModeliOnbellek = { deger, zaman: Date.now() };
  return deger;
}

/** EVREN açık ve kuyruk geride değilse true: mesajlar paketlenmeden tek tek işlenir. */
async function evrenTekTekMi(filtre: CozumFiltre): Promise<boolean> {
  if (filtre.model) return false;
  const m = await ilanModeli();
  if (!m || !m.startsWith("evren:")) return false;
  return (await kuyrukYasiDk()) < EVREN_MAX_KUYRUK_DK;
}

/** Net rota sinyali: telefon var ve en az 2 farklı il adı geçiyor. */
function rotaSinyaliVarMi(metin: string): boolean {
  return telefonVarMi(metin) && new Set(illeriBul(metin)).size >= 2;
}

/** İlan okuma çağrısı: A/B modeli verildiyse o; değilse ayardaki model (EVREN ise nano yedekli). */
async function ilanJson<T>(
  filtre: CozumFiltre,
  secenek: Omit<Parameters<typeof aiJson>[0], "model">,
  /** EVREN cevabı eksik görünürse (örn. net rotalı mesajdan ilan çıkmadı) aynı iş nano'ya verilir. */
  gecerli?: (cevap: T) => boolean
): Promise<T> {
  if (filtre.model) return aiJson<T>({ ...secenek, model: filtre.model });
  const model = (await ilanModeli()) || MODEL_HIZLI;
  // Claude (Anthropic kredisi): olmazsa (hata, kesilme, kredi/tavan bitti) aynı iş nano'ya.
  // Kredi ya da anahtar sorunu bu süreçte bir kez görülünce Claude tekrar denenmez.
  if (model.startsWith("claude:")) {
    const bugun = trGunStr();
    const claudeMusait = !claudeKaliciDevreDisi && claudeButceDolduGun !== bugun;
    let sonClaudeHata: unknown = null;
    if (claudeMusait) {
      try {
        return await aiJson<T>({ ...secenek, model });
      } catch (e) {
        const kod = e instanceof AiHatasi ? e.kod : "";
        // KESILDI durumunda yedek modele geçme — üst katman (paketKesilmeyeDiren) paketi ikiye bölsün!
        if (
          kod === "KESILDI" ||
          kod === "TEST_TAVAN" ||
          kod === "AI_KAPALI" ||
          kod === "TEST_IZIN_YOK"
        ) {
          throw e;
        }
        sonClaudeHata = e;
        if (kod === "KREDI_BITTI" || kod === "ANAHTAR_GECERSIZ" || kod === "ANAHTAR_YOK") {
          claudeKaliciDevreDisi = true;
        } else if (kod === "BUTCE_DOLDU") {
          claudeButceDolduGun = bugun;
        }
        console.warn(`[ilanCozumle] Claude olmadı (${e instanceof Error ? e.message.slice(0, 80) : e}) → yedek`);
      }
    }
    // Ücretsiz yedekler: önce NVIDIA, sonra EVREN, en son geçerli OpenAI anahtarı varsa nano
    if (nvidiaAnahtariVar()) {
      try {
        return await aiJson<T>({ ...secenek, model: NVIDIA_ILAN_MODELI, zamanAsimiMs: 45_000 });
      } catch (e) {
        if (aiSertDurdurma(e) || (e instanceof AiHatasi && e.kod === "KESILDI")) throw e;
        console.warn(`[ilanCozumle] NVIDIA olmadı (${e instanceof Error ? e.message.slice(0, 80) : e}) → yedek`);
      }
    }
    if (process.env.EVREN_API_KEY) {
      try {
        return await aiJson<T>({ ...secenek, model: "evren:gemma-4-31b", zamanAsimiMs: EVREN_ZAMAN_ASIMI_MS });
      } catch (e) {
        if (aiSertDurdurma(e) || (e instanceof AiHatasi && e.kod === "KESILDI")) throw e;
        console.warn(`[ilanCozumle] EVREN yedek olmadı (${e instanceof Error ? e.message.slice(0, 80) : e})`);
      }
    }
    if (!process.env.OPENAI_API_KEY) {
      if (sonClaudeHata) throw sonClaudeHata;
      throw new AiHatasi("Kullanılabilir yedek AI anahtarı yok.", "ANAHTAR_YOK");
    }
    try {
      return await aiJson<T>({ ...secenek, model: "gpt-5.4-nano" });
    } catch (e) {
      // Claude sadece geçici ağ/429 hatası verdiyse ve eski OpenAI anahtarının kredisi bitikse,
      // KREDI_BITTI fırlatıp tüm kuyruğu 15 dk dondurmak yerine Claude'un geçici hatasını döndür.
      if (sonClaudeHata && !claudeKaliciDevreDisi && e instanceof AiHatasi && e.kod === "KREDI_BITTI") {
        throw sonClaudeHata;
      }
      throw e;
    }
  }
  if (!model.startsWith("evren:")) return aiJson<T>({ ...secenek, model });
  // Kuyruk geride kaldıysa EVREN'i bekleme: doğrudan nano
  const yas = await kuyrukYasiDk();
  if (yas >= EVREN_MAX_KUYRUK_DK) {
    console.log(`[ilanCozumle] kuyruk ${Math.round(yas)} dk geride → EVREN atlandı, ${MODEL_HIZLI}`);
    return aiJson<T>({ ...secenek, model: MODEL_HIZLI });
  }
  // EVREN ücretsiz ama yavaş / arada 503: olmazsa aynı parça nano'ya
  let evrenCevap: T;
  try {
    evrenCevap = await aiJson<T>({ ...secenek, model, zamanAsimiMs: EVREN_ZAMAN_ASIMI_MS });
  } catch (e) {
    if (aiSertDurdurma(e) || (e instanceof AiHatasi && e.kod === "KESILDI")) throw e;
    console.warn(`[ilanCozumle] EVREN olmadı (${e instanceof Error ? e.message.slice(0, 80) : e}) → ${MODEL_HIZLI}`);
    return aiJson<T>({ ...secenek, model: MODEL_HIZLI });
  }
  if (gecerli && !gecerli(evrenCevap)) {
    console.log(`[ilanCozumle] EVREN eksik cevap (net rotalı mesajdan ilan çıkmadı) → ${MODEL_HIZLI}`);
    return aiJson<T>({ ...secenek, model: MODEL_HIZLI });
  }
  return evrenCevap;
}

async function tekParcaCozumle(
  parca: string,
  promptIlleri: string[],
  kaynak: string,
  filtre: CozumFiltre = {}
): Promise<{ ilanlar: CozulmusIlan[]; ele: CozumEleSayac }> {
  const girdi = guvenliKirp(parca, 12000);
  console.log(
    `[ilanCozumle] hamGirdi ${kaynak} guvenMin=${GUVEN_MIN_KAYIT}: ` +
      JSON.stringify(girdi.slice(0, 280))
  );
  const cikti = await ilanJson<IlanCikti>(filtre, {
    sistem: `${SISTEM}${kapsamTalimati(promptIlleri)}`,
    metin: `Bugünün tarihi: ${new Date().toISOString().slice(0, 10)}\n\nMETİN:\n${girdi}`,
    semaAdi: "yuk_ilanlari",
    sema: ILAN_LISTESI_SEMASI,
    // nano: minimal yok — none en ucuz geçerli effort
    caba: "none",
    maxCikti: AI_MAX_CIKTI,
    kaynak,
  }, (c) => (c.ilanlar?.length ?? 0) > 0 || !rotaSinyaliVarMi(parca));
  console.log(
    `[ilanCozumle] hamCevap ${kaynak}: ` +
      JSON.stringify(cikti).slice(0, 500)
  );

  const ele = bosCozumEle();
  const hamListe = cikti.ilanlar || [];
  if (hamListe.length === 0) ele.aiCevapBos += 1;

  const baglam = baglamCikar(parca);
  const filtreSet = new Set(filtre.filtreIlleri ?? promptIlleri);
  const sonuc: CozulmusIlan[] = [];
  const tekCikis = tekCikisliListe(hamListe.map((h) => h.nereden));
  for (const ham of hamListe) {
    let ilan = ilaniNormalize(ham, baglam, filtre.anaUs ?? null, filtreSet);
    if (!ilan.telefon) ilan.telefon = irtibatTelefonuBul(parca);

    let sebep = kullanilamazSebebi(ilan);
    if (sebep === "rotaYok") {
      const kurtar = yuklemeOlarakKurtar(ilan, parca, filtreSet);
      if (kurtar) {
        ilan = kurtar;
        sebep = null;
        console.log(
          `[ilanCozumle] YUKLEME_KURTAR ${ilan.cikisIl} (varış yok)`
        );
      }
    }
    if (sebep) {
      // Telefon + koridor ili → düşük güvenle yine de dene
      const kurtar = yuklemeOlarakKurtar(ilan, parca, filtreSet);
      if (kurtar) {
        ilan = kurtar;
      } else {
        ele[sebep] += 1;
        console.log(
          `[ilanCozumle] ${sebep} g=${ilan.guvenSkoru} ` +
            `${ilan.nereden || "?"}→${ilan.nereye || "?"} ` +
            `(${ilan.cikisIl || "-"}→${ilan.varisIl || "-"})`
        );
        continue;
      }
    }
    if (
      ilan.varisIl &&
      !yalnizBuRota(ilan, baglam) &&
      !tekCikis &&
      !rotaAyniSatirdaMi(ilan.nereden, ilan.nereye, parca)
    ) {
      const kurtar = yuklemeOlarakKurtar(ilan, parca, filtreSet);
      if (kurtar) {
        ilan = kurtar;
        console.log(
          `[ilanCozumle] SATIR→YUKLEME ${ilan.cikisIl} (satır elemesi yerine)`
        );
      } else if (ilan.telefon && ilan.cikisIl && filtreSet.has(ilan.cikisIl)) {
        // Telefon + koridor — atma, düşük güven
        ilan.guvenSkoru = Math.min(ilan.guvenSkoru, 35);
        console.log(
          `[ilanCozumle] SATIR_GEVSEK ${ilan.cikisIl}→${ilan.varisIl} g=${ilan.guvenSkoru}`
        );
      } else {
        ele.satirEle += 1;
        console.log(
          `[ilanCozumle] SATIR_ELE ${ilan.nereden || "?"}→${ilan.nereye || "?"} ` +
            `(çıkış/varış aynı satırda değil)`
        );
        continue;
      }
    }
    const { ele: kapsamEle, tip } = kapsamEleVeTip(ilan, filtreSet, parca);
    ele.modelCikti += 1;
    if (kapsamEle === "DISI") {
      // Telefon + koridor çıkış → yükleme kurtar
      const kurtar = yuklemeOlarakKurtar(ilan, parca, filtreSet);
      if (kurtar) {
        sonuc.push(kurtar);
        console.log(`[ilanCozumle] DISI→YUKLEME ${kurtar.cikisIl}`);
        continue;
      }
      ele.bolgeElenen += 1;
      console.log(
        `[ilanCozumle] BÖLGE_ELE DISI ${ilan.cikisIl}→${ilan.varisIl}` +
          ` (${ilan.nereden || "?"}→${ilan.nereye || "?"})`
      );
      continue;
    }
    console.log(
      `[ilanCozumle] koridor=${tip} ${ilan.cikisIl}→${ilan.varisIl || "?"}`
    );
    sonuc.push(ilan);
  }
  // AI kaç/kaçırdı → yükleme kurtarma
  if (sonuc.length === 0 && (telefonVarMi(parca) || irtibatTelefonuBul(parca))) {
    for (const ilan of yuklemeIlanlariMetinden(parca, filtreSet)) {
      sonuc.push(ilan);
      console.log(`[ilanCozumle] METIN_KURTAR ${ilan.cikisIl}`);
    }
  }
  return { ilanlar: rotaNormDedup(sonuc), ele };
}

async function tekParcaKesilmeyeDiren(
  parca: string,
  kapsamIlleri: string[],
  kaynak: string,
  filtre: CozumFiltre
): Promise<CozulmusIlan[]> {
  try {
    const r = await tekParcaCozumle(parca, kapsamIlleri, kaynak, filtre);
    return r.ilanlar;
  } catch (e) {
    if (!(e instanceof AiHatasi) || e.kod !== "KESILDI") throw e;
    const satirlar = parca.split("\n").filter((s) => s.trim().length > 0);
    if (satirlar.length < 4) throw e;
    const orta = Math.ceil(satirlar.length / 2);
    const sol = await tekParcaKesilmeyeDiren(
      satirlar.slice(0, orta).join("\n"),
      kapsamIlleri,
      `${kaynak}.a`,
      filtre
    );
    const sag = await tekParcaKesilmeyeDiren(
      satirlar.slice(orta).join("\n"),
      kapsamIlleri,
      `${kaynak}.b`,
      filtre
    );
    return rotaNormDedup([...sol, ...sag]);
  }
}

/** Serbest metinden yük ilanlarını çıkarır. Uzun listeler 5'er rota parçalanır. */
export async function ilanlariCozumle(
  hamMetin: string,
  kapsamIlleri: string[] = [],
  filtre: CozumFiltre = {}
): Promise<CozulmusIlan[]> {
  const metin = hamMetin.trim();
  if (metin.length < 12) return [];
  const onek = filtre.kaynakOnek ? `${filtre.kaynakOnek}.` : "";

  const parcalar = mesajiAiParcalarinaBol(metin, AI_MAX_ROTA_PARCA);
  if (parcalar.length <= 1) {
    return tekParcaKesilmeyeDiren(
      metin,
      kapsamIlleri,
      `${onek}ilanCozumle.tek`,
      filtre
    );
  }

  const sonuc: CozulmusIlan[] = [];
  for (let i = 0; i < parcalar.length; i++) {
    const dilim = await tekParcaKesilmeyeDiren(
      parcalar[i],
      kapsamIlleri,
      `${onek}ilanCozumle.tek.p${i + 1}`,
      filtre
    );
    sonuc.push(...dilim);
  }
  return sonuc;
}

export type MesajGirdisi = { anahtar: number; metin: string };
export type MesajIlani = { anahtar: number; ilan: CozulmusIlan };

/** Koridor eleme kırılımı — günlük sayaç için. */
export type BolgeEleKirilim = {
  cikisDisi: number;
  varisDisi: number;
  ikisiDisi: number;
};

export const BOS_BOLGE_KIRILIM: BolgeEleKirilim = {
  cikisDisi: 0,
  varisDisi: 0,
  ikisiDisi: 0,
};

export function bolgeKirilimTopla(
  a: BolgeEleKirilim,
  b: BolgeEleKirilim
): BolgeEleKirilim {
  return {
    cikisDisi: a.cikisDisi + b.cikisDisi,
    varisDisi: a.varisDisi + b.varisDisi,
    ikisiDisi: a.ikisiDisi + b.ikisiDisi,
  };
}

/** Çıkış/varış koridor dışı mı — hangisi? */
export function bolgeEleTuru(
  cikis: string | null | undefined,
  varis: string | null | undefined,
  iller: Set<string>
): keyof BolgeEleKirilim | null {
  if (iller.size === 0 || iller.size >= 70) return null;
  if (!cikis || !varis) return "ikisiDisi";
  const cOk = iller.has(cikis);
  const vOk = iller.has(varis);
  if (cOk && vOk) return null;
  if (!cOk && !vOk) return "ikisiDisi";
  if (!cOk) return "cikisDisi";
  return "varisDisi";
}

export type MesajCozumRaporu = {
  ilanlar: MesajIlani[];
  /** Model yazdı ama sunucu bölge dışı diye eledi. */
  bolgeElenen: number;
  /** BOLGE_ROTA alt kırılımı. */
  bolgeKirilim: BolgeEleKirilim;
  /** Modelden gelen toplam ilan (elemeden önce). */
  modelCikti: number;
  /** Funnel kırılımı. */
  ele: CozumEleSayac;
};

/**
 * Çözümleme kapsamı — prompt ve sunucu AYNI liste.
 * İki uç da hattın içindeyse yaz. Doğu ucu ve İstanbul Avrupa yakası yazılmaz.
 */
function kapsamTalimati(iller: string[]): string {
  if (iller.length === 0 || iller.length >= 70) return "";
  return `

KAPSAM (KORİDOR — HEM ÇIKIŞ HEM VARIŞ LİSTEDE OLMALI):
- YALNIZ hem yükleme (çıkış) hem boşaltma (varış) yeri aşağıdaki il listesindeyse YAZ (Ankara→İzmir, Konya→Kocaeli, Denizli→Gebze, Kayseri→Mersin, Zonguldak→Bursa, Hatay→Ankara).
- Çıkışı VEYA varışı liste dışındaysa ASLA YAZMA (örn. Samsun→Ankara, Ankara→Samsun, Malatya→Kayseri, Sivas→Ankara, Çanakkale→Bursa, Ankara→Van, Konya→Erzurum, Gebze→Edirne YAZILMAZ; varışı silip nereye=null uydurma!).
- "ANKARA YÜKLEME", "GEBZE YÜKLEMELİ" gibi mesajda HİÇBİR varış ili yazılmamış açık varışlı yüklerde çıkış listedeyse nereye=null olarak YAZ.
- İstanbul'da yalnız köprünün bu tarafı (Anadolu): Pendik, Tuzla, Kartal,
  Kurtköy, Ataşehir, Ümraniye, Sancaktepe, Sultanbeyli, Çekmeköy, Gebze. Bunları YAZ.
- Köprünün ilerisi YAZMA: İkitelli, Bağcılar, Esenyurt, Hadımköy,
  Yenibosna, Avcılar, Beylikdüzü.
- İlçe/mahalle/OSB adını bağlı ile yaz; il adı yazmasa da bil (Beypazarı=Ankara,
  Gerede=Bolu, Gebze=Kocaeli, Pendik=İstanbul, Nilüfer=Bursa, Aliağa=İzmir,
  Tosçelik=Osmaniye, Hendek=Sakarya, Kemalpaşa=İzmir, M.Kemalpaşa=Bursa, Muradiye OSB=Manisa,
  Ereğli tek başına belirsiz: Kdz. Ereğli=Zonguldak, Konya Ereğli=Konya).
İller: ${iller.join(", ")}
İlçe/semt → bağlı il (Ostim→Ankara, Gebze→Kocaeli, Tuzla→İstanbul,
Yahşihan→Kırıkkale, Gölbaşı→Ankara, Beypazarı→Ankara, Gerede→Bolu).`;
}

/**
 * Kayda alınmayacak mı?
 * - Yalnız TAM (iki uç koridorda) ve gerçek varışsız CIKIS (varisIl === null, çıkışı koridorda) kalır.
 * - Çıkışı veya varışı koridor dışı olanlar (VARIS dahil) ve İstanbul Avrupa yakası elenir.
 */
function kapsamEleVeTip(
  ilan: CozulmusIlan,
  iller: Set<string>,
  hamMetin?: string | null
): { ele: "DISI" | null; tip: KoridorTipi } {
  const tip = koridorTipiBelirle(iller, ilan.cikisIl, ilan.varisIl);
  ilan.koridorTipi = tip;
  const koridorGecerli =
    tip === "TAM" ||
    (tip === "CIKIS" && !ilan.varisIl);
  if (!koridorGecerli) return { ele: "DISI", tip };
  // Çok noktalı çıkış/varış ("Gebze + Çorlu" veya "Aksaray + Diyarbakır") içinde tek bir koridor dışı il bile varsa ele!
  if (iller.size > 0 && iller.size < 70) {
    const ucIller = [...illeriBul(ilan.nereden), ...illeriBul(ilan.nereye)];
    if (ucIller.some((il) => !iller.has(il))) {
      return { ele: "DISI", tip: "DISI" };
    }
  }
  // Kısa mesajda AI liste dışı varışı yutup varisIl=null bıraktıysa ("Ankara -> Samsun" / "Kayseri -> Malatya") yakala ve ele!
  if (
    !ilan.varisIl &&
    hamMetin &&
    iller.size > 0 &&
    satirlaraBol(hamMetin).length <= 3 &&
    illeriBul(hamMetin).some((il) => !iller.has(il))
  ) {
    return { ele: "DISI", tip: "DISI" };
  }
  // Köprünün Avrupa yakası elenir. Anadolu yakası kalır.
  if (
    kopruGecisliMi(
      {
        cikisIl: ilan.cikisIl,
        varisIl: ilan.varisIl,
        nereden: ilan.nereden,
        nereye: ilan.nereye,
        hamMetin,
      },
      iller
    )
  ) {
    return { ele: "DISI", tip };
  }
  return { ele: null, tip };
}

/**
 * Chunk'ları çağrı başına en fazla AI_MAX_ROTA_PARCA rota VE
 * AI_MAX_MESAJ_PARCA dilim olacak şekilde paketler.
 * (Rota=0 sayılan kısa mesajlar eskiden sınırsız paketlenip 2500'e dayanıyordu.)
 */
function rotaPaketleri(mesajlar: MesajGirdisi[]): MesajGirdisi[][] {
  const genis: MesajGirdisi[] = [];
  for (const m of mesajlar) {
    for (const p of mesajiAiParcalarinaBol(m.metin, AI_MAX_ROTA_PARCA)) {
      genis.push({ anahtar: m.anahtar, metin: p });
    }
  }

  const mesajLimit = Math.max(1, Math.floor(AI_MAX_MESAJ_PARCA) || 3);
  const paketler: MesajGirdisi[][] = [];
  let mevcut: MesajGirdisi[] = [];
  let rotaToplam = 0;
  for (const m of genis) {
    const r = rotaSatirSayisi(m.metin);
    const tasma =
      mevcut.length > 0 &&
      (rotaToplam + r > AI_MAX_ROTA_PARCA || mevcut.length >= mesajLimit);
    if (tasma) {
      paketler.push(mevcut);
      mevcut = [];
      rotaToplam = 0;
    }
    mevcut.push(m);
    rotaToplam += r;
  }
  if (mevcut.length > 0) paketler.push(mevcut);
  return paketler;
}

async function partiPaketiCozumle(
  paket: MesajGirdisi[],
  promptIlleri: string[],
  kaynak: string,
  filtre: CozumFiltre = {}
): Promise<MesajCozumRaporu> {
  const govde = paket
    .map((m, sira) => `[${sira + 1}]\n${guvenliKirp(m.metin.trim(), 4500)}`)
    .join("\n\n");
  console.log(
    `[ilanCozumle] hamGirdi ${kaynak} ids=${paket.map((p) => p.anahtar).join(",")} ` +
      `guvenMin=${GUVEN_MIN_KAYIT}: ` +
      JSON.stringify(govde.slice(0, 400))
  );

  const cikti = await ilanJson<MesajIlanCikti>(filtre, {
    sistem: `${SISTEM}

Mesajlar [1], [2] gibi numaralarla ayrılmıştır. Her ilan için mesajNo
alanına ilanın alındığı mesajın numarasını yaz. Bir mesajda birden fazla
ilan varsa hepsini ayrı ayrı listele.${kapsamTalimati(promptIlleri)}`,
    metin: `Bugünün tarihi: ${new Date().toISOString().slice(0, 10)}\n\nMESAJLAR:\n${govde}`,
    semaAdi: "mesaj_yuk_ilanlari",
    sema: MESAJ_ILAN_SEMASI,
    caba: "none",
    maxCikti: AI_MAX_CIKTI,
    kaynak,
  }, (c) => {
    const var0 = new Set((c.ilanlar ?? []).map((i) => i.mesajNo));
    return paket.every((m, sira) => var0.has(sira + 1) || !rotaSinyaliVarMi(m.metin));
  });
  console.log(
    `[ilanCozumle] hamCevap ${kaynak}: ` + JSON.stringify(cikti).slice(0, 500)
  );

  const baglamlar = paket.map((m) => baglamCikar(m.metin));
  const filtreSet = new Set(filtre.filtreIlleri ?? promptIlleri);
  const ilanlar: MesajIlani[] = [];
  let bolgeElenen = 0;
  const bolgeKirilim: BolgeEleKirilim = { ...BOS_BOLGE_KIRILIM };
  let modelCikti = 0;
  const ele = bosCozumEle();
  const hamListe = cikti.ilanlar || [];
  if (hamListe.length === 0) ele.aiCevapBos += 1;

  const tekCikisMesaj = new Map<number, boolean>();
  for (const no of new Set(hamListe.map((h) => Math.round(h.mesajNo)))) {
    tekCikisMesaj.set(no - 1, tekCikisliListe(hamListe.filter((h) => Math.round(h.mesajNo) === no).map((h) => h.nereden)));
  }
  for (const ham of hamListe) {
    const sira = Math.round(ham.mesajNo) - 1;
    const kaynakMesaj = paket[sira];
    if (!kaynakMesaj) continue;

    let ilan = ilaniNormalize(ham, baglamlar[sira], filtre.anaUs ?? null, filtreSet);
    if (!ilan.telefon) ilan.telefon = irtibatTelefonuBul(kaynakMesaj.metin);

    let sebep = kullanilamazSebebi(ilan);
    if (sebep) {
      const kurtar = yuklemeOlarakKurtar(ilan, kaynakMesaj.metin, filtreSet);
      if (kurtar) {
        ilan = kurtar;
        sebep = null;
      } else {
        ele[sebep] += 1;
        console.log(
          `[ilanCozumle] ${sebep} g=${ilan.guvenSkoru} ham=#${kaynakMesaj.anahtar} ` +
            `${ilan.nereden || "?"}→${ilan.nereye || "?"}`
        );
        continue;
      }
    }
    if (
      ilan.varisIl &&
      !yalnizBuRota(ilan, baglamlar[sira]) &&
      !tekCikisMesaj.get(sira) &&
      !rotaAyniSatirdaMi(ilan.nereden, ilan.nereye, kaynakMesaj.metin)
    ) {
      const kurtar = yuklemeOlarakKurtar(ilan, kaynakMesaj.metin, filtreSet);
      if (kurtar) {
        ilan = kurtar;
      } else if (
        ilan.telefon &&
        ilan.cikisIl &&
        filtreSet.has(ilan.cikisIl)
      ) {
        ilan.guvenSkoru = Math.min(ilan.guvenSkoru, 35);
      } else {
        ele.satirEle += 1;
        console.log(
          `[ilanCozumle] SATIR_ELE ${ilan.nereden || "?"}→${ilan.nereye || "?"} ` +
            `(çıkış/varış aynı satırda değil)`
        );
        continue;
      }
    }
    modelCikti += 1;
    ele.modelCikti += 1;
    const { ele: kapsamEle, tip } = kapsamEleVeTip(ilan, filtreSet, kaynakMesaj.metin);
    if (kapsamEle === "DISI") {
      const kurtar = yuklemeOlarakKurtar(ilan, kaynakMesaj.metin, filtreSet);
      if (kurtar) {
        ilanlar.push({ anahtar: kaynakMesaj.anahtar, ilan: kurtar });
        continue;
      }
      bolgeElenen += 1;
      ele.bolgeElenen += 1;
      bolgeKirilim.ikisiDisi += 1;
      console.log(
        `[ilanCozumle] BÖLGE_ELE DISI ${ilan.cikisIl}→${ilan.varisIl}` +
          ` (${ilan.nereden || "?"}→${ilan.nereye || "?"})`
      );
      continue;
    }
    if (tip === "VARIS") {
      bolgeKirilim.cikisDisi += 1;
    }
    console.log(
      `[ilanCozumle] koridor=${tip} ham=#${kaynakMesaj.anahtar} ` +
        `${ilan.cikisIl}→${ilan.varisIl || "?"}`
    );
    ilanlar.push({ anahtar: kaynakMesaj.anahtar, ilan });
  }

  // AI boş / hepsi elendi ama telefon+koridor yükleme var → kurtar
  for (const m of paket) {
    if (ilanlar.some((x) => x.anahtar === m.anahtar)) continue;
    if (!telefonVarMi(m.metin) && !irtibatTelefonuBul(m.metin)) continue;
    const kurtarilan = yuklemeIlanlariMetinden(m.metin, filtreSet);
    for (const ilan of kurtarilan) {
      ilanlar.push({ anahtar: m.anahtar, ilan });
      console.log(
        `[ilanCozumle] METIN_KURTAR ham=#${m.anahtar} ${ilan.cikisIl}`
      );
    }
  }

  return { ilanlar, bolgeElenen, bolgeKirilim, modelCikti, ele };
}

const FIRMA_KELIME = /\b(lojistik|nakliyat|nakliye|tasimacilik|ltd|sti|tic|san|insaat|firma)\b/;
const INER_KELIME = /\b(iner|indirir|indirme|bosaltir|bosaltma|teslim|teslimat)\b/;
const YUKLER_KELIME = /\b(yukler|yuklenir|yuklenecek|yukleme|yuklemeli|cikisli|cikis|sarar)\b/;

/**
 * Ok/tire olmadan alt alta yazılmış rota: "KOCAELİ GEBZE 📍\nANKARA TEMELLİ 📍".
 * AI bunu iki ayrı varışsız çıkış sanıyor. Kısa mesajda yalnız iki kısa yer
 * satırı varsa (rakam, firma adı, satır içi ok/tire yok) ilki çıkış, ikincisi
 * varış; "MENEMEN İNER / BURSA YÜKLER" gibi ters yazımda yön çevrilir.
 */
export function altAltaRota(
  metin: string
): { nereden: string; cikisIl: string; nereye: string; varisIl: string } | null {
  if (metin.length >= 400) return null;
  // Yurt dışı rota (yabancı ülke adı geçince ikinci yer satırı varış olmayabilir)
  if ((metin.match(/[\u{1F1E6}-\u{1F1FF}]{2}/gu) ?? []).some((b) => b !== "🇹🇷")) return null;
  if (/\b(romanya|gurcistan|bulgaristan|azerbaycan|rusya|iran|irak|suriye|yunanistan|yurtdisi|ihracat|is ilan\w*)\b/.test(sadelestir(metin))) return null;
  const satirlar = metin
    .replace(/\|/g, "\n")
    .replace(/(📍|🚛|🚚|⛔|✨|⭐|🟡|🔴|🏀|✈️|•|●|▪|✅|🔸)/gu, "\n$1")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  const yerler: { satir: string; sade: string; il: string }[] = [];
  for (const satir of satirlar) {
    const iller = [...new Set(illeriBul(satir))];
    if (iller.length === 0) continue;
    const sade = sadelestir(satir);
    if (
      iller.length > 1 ||
      sade.length > 40 ||
      /\d/.test(sade) ||
      FIRMA_KELIME.test(sade) ||
      /[-–—>➡→⏩/]/u.test(satir)
    ) {
      return null;
    }
    yerler.push({ satir: satir.replace(/[^\p{L}\s]/gu, " ").replace(/\s+/g, " ").trim(), sade, il: iller[0] });
  }
  if (yerler.length !== 2 || yerler[0].il === yerler[1].il) return null;
  let [cikis, varis] = yerler;
  const ilkIner = INER_KELIME.test(cikis.sade);
  const ikinciYukler = YUKLER_KELIME.test(varis.sade);
  if (ilkIner && ikinciYukler) [cikis, varis] = [varis, cikis];
  else if (ilkIner || ikinciYukler) return null;
  return { nereden: cikis.satir, cikisIl: cikis.il, nereye: varis.satir, varisIl: varis.il };
}

/**
 * Ham metinden "ANKARA YÜKLEME" satırlarını çıkar (AI kaçırdıysa).
 */
export function yuklemeIlanlariMetinden(
  metin: string,
  koridor: Set<string>
): CozulmusIlan[] {
  if (bosAracYukAriyorMu(metin)) return [];
  // Metinde koridor dışı bir il de geçiyorsa ("Ankara yükler Van iner") varışsız yükleme diye kurtarma!
  const tumIller = [...new Set(illeriBul(metin))];
  if (tumIller.some((il) => !koridor.has(il))) return [];

  const tel = irtibatTelefonuBul(metin) || telefonlariCikar(metin)[0] || null;
  if (!tel) return [];
  const uzunluk = tirUzunlukMetre(metin);
  const kod = aracKoduBul(metin) || (uzunluk != null ? "TENTELI" : null);
  const sonuc: CozulmusIlan[] = [];
  const gorulen = new Set<string>();
  for (const satir of satirlaraBol(metin)) {
    if (!yuklemeIfadesiVarMi(satir)) continue;
    const iller = illeriBul(satir).filter((il) => koridor.has(il));
    for (const il of iller) {
      if (gorulen.has(il)) continue;
      if (il === "İstanbul" && kopruGecisliMi({ cikisIl: il, nereden: satir, hamMetin: metin }, koridor)) {
        continue;
      }
      gorulen.add(il);
      sonuc.push({
        firmaAdi: null,
        ilgiliKisi: null,
        telefon: tel,
        nereden: il,
        nereye: null,
        cikisIl: il,
        varisIl: null,
        yuklemeTarihi: null,
        ucret: null,
        fiyatTon: null,
        fiyatBelirsiz: true,
        tonaj: null,
        aracTipi: uzunluk != null ? `tenteli ${uzunluk}m` : kod,
        aracTipiKod: kod,
        aracUzunluk: uzunluk,
        koridorTipi: "CIKIS",
        yukTipi: null,
        guvenSkoru: 45,
      });
    }
  }
  return sonuc;
}

function raporBirlestir(a: MesajCozumRaporu, b: MesajCozumRaporu): MesajCozumRaporu {
  return {
    ilanlar: [...a.ilanlar, ...b.ilanlar],
    bolgeElenen: a.bolgeElenen + b.bolgeElenen,
    bolgeKirilim: bolgeKirilimTopla(a.bolgeKirilim, b.bolgeKirilim),
    modelCikti: a.modelCikti + b.modelCikti,
    ele: cozumEleTopla(a.ele, b.ele),
  };
}

/**
 * Paket KESILDI olursa: önceki başarıyı koru, paketi böl / daha ince
 * chunk'la yeniden dene. Tüm parti'yi baştan atma.
 */
async function paketKesilmeyeDiren(
  paket: MesajGirdisi[],
  promptIlleri: string[],
  kaynak: string,
  filtre: CozumFiltre,
  derinlik = 0
): Promise<MesajCozumRaporu> {
  try {
    return await partiPaketiCozumle(paket, promptIlleri, kaynak, filtre);
  } catch (hata) {
    if (!(hata instanceof AiHatasi) || hata.kod !== "KESILDI") throw hata;

    const tahmini = paket.reduce((s, m) => s + rotaSatirSayisi(m.metin), 0);
    console.warn(
      `[ilanCozumle] KESILDI ${kaynak} ~${tahmini} rota / ${paket.length} dilim` +
        ` — çıktı israf; bölünüyor (derinlik ${derinlik})`
    );

    if (paket.length >= 2) {
      const orta = Math.ceil(paket.length / 2);
      const sol = await paketKesilmeyeDiren(
        paket.slice(0, orta),
        promptIlleri,
        `${kaynak}.a`,
        filtre,
        derinlik + 1
      );
      const sag = await paketKesilmeyeDiren(
        paket.slice(orta),
        promptIlleri,
        `${kaynak}.b`,
        filtre,
        derinlik + 1
      );
      return raporBirlestir(sol, sag);
    }

    // Tek dilim: daha küçük rota chunk'larıyla tek-mesaj yoluna düş.
    const m = paket[0];
    const inceLimit = Math.max(2, Math.floor(AI_MAX_ROTA_PARCA / 2));
    let dilimler = mesajiAiParcalarinaBol(m.metin, inceLimit);
    if (dilimler.length <= 1) {
      const hamSatirlar = m.metin.split(/\r?\n/).filter((s) => s.trim());
      if (hamSatirlar.length >= 6) {
        const orta = Math.ceil(hamSatirlar.length / 2);
        const teller = telefonlariCikar(m.metin).map((t) => `İrtibat: ${t}`);
        dilimler = [
          [...hamSatirlar.slice(0, orta), ...teller].join("\n"),
          [hamSatirlar[0]!, ...hamSatirlar.slice(orta), ...teller].join("\n"),
        ];
      }
    }
    if (dilimler.length <= 1 && derinlik >= 2) {
      console.warn(
        `[ilanCozumle] KESILDI vazgeçildi ${kaynak} — ~${tahmini} rota kaybedildi`
      );
      return {
        ilanlar: [],
        bolgeElenen: 0,
        bolgeKirilim: { ...BOS_BOLGE_KIRILIM },
        modelCikti: 0,
        ele: bosCozumEle(),
      };
    }

    const ilanlar: MesajIlani[] = [];
    let bolgeElenen = 0;
    let bolgeKirilim: BolgeEleKirilim = { ...BOS_BOLGE_KIRILIM };
    let modelCikti = 0;
    let ele = bosCozumEle();
    const hedefler = dilimler.length > 1 ? dilimler : [m.metin];
    for (let i = 0; i < hedefler.length; i++) {
      try {
        const parca = await tekParcaCozumle(
          hedefler[i],
          promptIlleri,
          `${kaynak}.tek${i + 1}`,
          filtre
        );
        modelCikti += parca.ilanlar.length;
        ele = cozumEleTopla(ele, parca.ele);
        for (const ilan of parca.ilanlar) {
          ilanlar.push({ anahtar: m.anahtar, ilan });
        }
      } catch (e) {
        if (e instanceof AiHatasi && e.kod === "KESILDI" && derinlik < 3) {
          const alt = await paketKesilmeyeDiren(
            [{ anahtar: m.anahtar, metin: hedefler[i] }],
            promptIlleri,
            `${kaynak}.r${i + 1}`,
            filtre,
            derinlik + 1
          );
          ilanlar.push(...alt.ilanlar);
          bolgeElenen += alt.bolgeElenen;
          bolgeKirilim = bolgeKirilimTopla(bolgeKirilim, alt.bolgeKirilim);
          modelCikti += alt.modelCikti;
          ele = cozumEleTopla(ele, alt.ele);
          continue;
        }
        throw e;
      }
    }
    return { ilanlar, bolgeElenen, bolgeKirilim, modelCikti, ele };
  }
}

/**
 * Grup mesajlarını çözümler; her ilan geldiği mesaja bağlanır.
 * Uzun listeler 5 rota/çağrı paketlerine bölünür — kesilme / yeniden
 * deneme israfını önlemek için.
 */
export async function mesajlariCozumle(
  mesajlar: MesajGirdisi[],
  kapsamIlleri: string[] = [],
  filtre: CozumFiltre = {}
): Promise<MesajCozumRaporu> {
  const gecerli = mesajlar.filter((m) => m.metin.trim().length >= 12);
  if (gecerli.length === 0) {
    return {
      ilanlar: [],
      bolgeElenen: 0,
      bolgeKirilim: { ...BOS_BOLGE_KIRILIM },
      modelCikti: 0,
      ele: bosCozumEle(),
    };
  }

  const paketler = rotaPaketleri(gecerli);
  const ilanlar: MesajIlani[] = [];
  let bolgeElenen = 0;
  let bolgeKirilim: BolgeEleKirilim = { ...BOS_BOLGE_KIRILIM };
  let modelCikti = 0;
  let ele = bosCozumEle();

  // EVREN paketli işte yavaş ve gevşek: mesajlar tek tek, birkaçı aynı anda (sıra korunur)
  const tekTek = await evrenTekTekMi(filtre);
  const isler = tekTek ? paketler.flatMap((p) => p.map((m) => [m])) : paketler;
  const raporlar: Awaited<ReturnType<typeof paketKesilmeyeDiren>>[] = new Array(isler.length);
  let siradaki = 0;
  await Promise.all(
    Array.from({ length: Math.min(tekTek ? EVREN_ESZAMANLI : Number(process.env.AI_ESZAMANLI || 4), isler.length) }, async () => {
      while (siradaki < isler.length) {
        const i = siradaki++;
        const kaynak = isler.length > 1 ? `ilanCozumle.parti.p${i + 1}` : "ilanCozumle.parti";
        raporlar[i] = await paketKesilmeyeDiren(isler[i], kapsamIlleri, kaynak, filtre);
      }
    })
  );

  for (const rapor of raporlar) {
    ilanlar.push(...rapor.ilanlar);
    bolgeElenen += rapor.bolgeElenen;
    bolgeKirilim = bolgeKirilimTopla(bolgeKirilim, rapor.bolgeKirilim);
    modelCikti += rapor.modelCikti;
    ele = cozumEleTopla(ele, rapor.ele);
  }

  const filtreSetSon = new Set(filtre.filtreIlleri ?? kapsamIlleri);

  // Alt alta rota: AI hepsini varışsız çıkış saydıysa veya tek rotalı mesajı boş geçtiyse
  for (const m of gecerli) {
    if (bosAracYukAriyorMu(m.metin)) continue;
    const ait = ilanlar.filter((x) => x.anahtar === m.anahtar);
    if (ait.some((x) => x.ilan.varisIl)) continue;
    const rota = altAltaRota(m.metin);
    if (!rota) continue;
    if (ait.length === 0) {
      const mesajTel = irtibatTelefonuBul(m.metin) || telefonlariCikar(m.metin)[0] || null;
      if (!mesajTel) continue;
      const uzunluk = tirUzunlukMetre(m.metin);
      const kod = aracKoduBul(m.metin) || (uzunluk != null ? "TENTELI" : null);
      const aday: CozulmusIlan = {
        firmaAdi: null,
        ilgiliKisi: null,
        telefon: mesajTel,
        nereden: rota.nereden,
        nereye: rota.nereye,
        cikisIl: rota.cikisIl,
        varisIl: rota.varisIl,
        yuklemeTarihi: null,
        ucret: null,
        fiyatTon: null,
        fiyatBelirsiz: true,
        tonaj: null,
        aracTipi: uzunluk != null ? `tenteli ${uzunluk}m` : kod,
        aracTipiKod: kod,
        aracUzunluk: uzunluk,
        koridorTipi: null,
        yukTipi: null,
        guvenSkoru: 55,
      };
      if (filtreSetSon.size > 0 && kapsamEleVeTip(aday, filtreSetSon, m.metin).ele === "DISI") continue;
      ilanlar.push({ anahtar: m.anahtar, ilan: aday });
      console.log(`[ilanCozumle] ALT_ALTA_ROTA_KURTAR #${m.anahtar} ${rota.cikisIl}→${rota.varisIl}`);
      continue;
    }
    const telefonlar = new Set<string>();
    const onarilan: MesajIlani[] = [];
    for (const x of ait) {
      const tel = x.ilan.telefon || "";
      if (telefonlar.has(tel)) continue;
      telefonlar.add(tel);
      const aday: CozulmusIlan = { ...x.ilan, ...rota, koridorTipi: null };
      if (filtreSetSon.size > 0 && kapsamEleVeTip(aday, filtreSetSon, m.metin).ele === "DISI") continue;
      onarilan.push({ anahtar: m.anahtar, ilan: aday });
    }
    for (const x of ait) ilanlar.splice(ilanlar.indexOf(x), 1);
    ilanlar.push(...onarilan);
    if (onarilan.length > 0) {
      console.log(`[ilanCozumle] ALT_ALTA_ROTA #${m.anahtar} ${rota.cikisIl}→${rota.varisIl} (${onarilan.length} ilan)`);
    }
  }

  // Toplu ve tekil ilan tamamlama: model listedeki rotaların bir kısmını veya tek rotalı net mesajı atladığında
  // satırdan kesin okunabilen rotalar (iki il aynı satırda + yön/tire/ok, ya da açık ortak çıkış başlığı + tek il)
  // şablon alınarak eklenir. Boş araç arayan şoför ilanlarında ve yurt dışı mesajlarda yapılmaz.
  for (const m of gecerli) {
    if (bosAracYukAriyorMu(m.metin)) continue;
    const ait = ilanlar.filter((x) => x.anahtar === m.anahtar);
    const mesajTel = irtibatTelefonuBul(m.metin) || telefonlariCikar(m.metin)[0] || null;
    // Model hiç ilan çıkaramadıysa da mesajın telefonu varsa boş şablonla devam edilir
    const sablon: MesajIlani | null =
      ait.find((x) => telefonVarMi(x.ilan.telefon || "")) ??
      (mesajTel
        ? {
            anahtar: m.anahtar,
            ilan: {
              firmaAdi: null,
              ilgiliKisi: null,
              telefon: mesajTel,
              nereden: null,
              nereye: null,
              cikisIl: null,
              varisIl: null,
              yuklemeTarihi: null,
              ucret: null,
              fiyatTon: null,
              fiyatBelirsiz: false,
              tonaj: null,
              aracTipi: null,
              aracTipiKod: null,
              aracUzunluk: null,
              koridorTipi: null,
              yukTipi: null,
              guvenSkoru: 55,
            },
          }
        : null);
    if (!sablon) continue;
    const sade = sadelestir(m.metin);
    if (YURT_DISI_METIN.test(sade) || /[\u{1F1E6}-\u{1F1FF}]{2}/u.test(m.metin.replace(/🇹🇷/g, ""))) continue;
    let rotalar = hamRotalariCikar(m.metin);
    if (rotalar.length === 0 && ait.length === 0) {
      const tekYon = acikYonBul(m.metin);
      if (tekYon) rotalar = [{ cikisIl: tekYon.cikisIl, varisIl: tekYon.varisIl, satir: m.metin }];
    }
    if (rotalar.length < 1 || rotalar.length > 30) continue;
    const ortakCikisAcik = /(dan|den|tan|ten) (yukler|yukleme|yuklemeli|yuklemeler|cikisli)\b|\b(yuklemeli|cikisli) (yukler|isler)\b/.test(sade);
    // Fiyat listesi ("SİVAS 2000+", "TARSUS 1700+" …): başlıkta tek il varsa o il ortak çıkıştır
    const baglamIlleri = new Set(illeriBul(satirlaraBol(m.metin).filter((l) => !rotaSatiriMi(l)).join(" | ")));
    const fiyatSatiri = rotalar.filter((x) => new Set(illeriBul(x.satir)).size === 1 && /\d{3,4}\s*\+/.test(x.satir)).length;
    const fiyatListesi = fiyatSatiri >= 3 && baglamIlleri.size === 1;
    const mevcut = new Set(ait.map((x) => `${x.ilan.cikisIl}|${x.ilan.varisIl}`));
    let eklenen = 0;
    for (const r of rotalar) {
      if (mevcut.has(`${r.cikisIl}|${r.varisIl}`)) continue;
      // İki il: aralarında rota işareti olmalı ("BİGA, ÇAN, BANDIRMA TIR GARAJLARI" adres listesidir)
      const ikiIl =
        new Set(illeriBul(r.satir)).size >= 2 &&
        !r.satir.includes(",") &&
        /[-–—/>→➡➜▶►👉]|\b(dan|den|tan|ten|yukler|yukleme|iner|teslim)\b|(dan|den|tan|ten)\s/iu.test(sadelestir(r.satir) + " " + r.satir);
      const tekIl = new Set(illeriBul(r.satir)).size === 1;
      if (!ikiIl && !(tekIl && (ortakCikisAcik || fiyatListesi))) continue;
      const uzunluk = tirUzunlukMetre(r.satir) || tirUzunlukMetre(m.metin) || null;
      const kod = aracKoduBul(r.satir) || (rotalar.length === 1 ? aracKoduBul(m.metin) : null) || (uzunluk != null ? "TENTELI" : null);
      const yeniIlan: CozulmusIlan = {
        ...sablon.ilan,
        nereden: r.cikisIl,
        nereye: r.varisIl,
        cikisIl: r.cikisIl,
        varisIl: r.varisIl,
        ucret: null,
        fiyatTon: null,
        fiyatBelirsiz: false,
        tonaj: null,
        aracTipi: uzunluk != null ? `tenteli ${uzunluk}m` : kod,
        aracTipiKod: kod,
        aracUzunluk: uzunluk,
        yukTipi: null,
        koridorTipi: null,
        guvenSkoru: Math.max(45, Math.min(sablon.ilan.guvenSkoru, 65)),
      };
      if (filtreSetSon.size > 0 && kapsamEleVeTip(yeniIlan, filtreSetSon, m.metin).ele === "DISI") continue;
      mevcut.add(`${r.cikisIl}|${r.varisIl}`);
      ilanlar.push({ anahtar: m.anahtar, ilan: yeniIlan });
      eklenen += 1;
    }
    if (eklenen > 0) {
      // Varışsız kalan (yalnız çıkış) şablon kayıtları artık gereksiz: aynı çıkışın varışlısı eklendi
      for (const x of ait) {
        if (!x.ilan.varisIl && ilanlar.some((y) => y.anahtar === m.anahtar && y.ilan.varisIl && y.ilan.cikisIl === x.ilan.cikisIl)) {
          ilanlar.splice(ilanlar.indexOf(x), 1);
        }
      }
      console.log(`[ilanCozumle] TOPLU_TAMAMLA #${m.anahtar} +${eklenen} rota (model ${ait.length}, satır ${rotalar.length})`);
    }
  }

  if (bolgeElenen > 0 || ele.aiCevapBos > 0 || ele.rotaYok > 0) {
    console.log(
      `[ilanCozumle] ele funnel: ` +
        JSON.stringify({ ...ele, bolgeKirilim, kabul: ilanlar.length })
    );
  }

  return { ilanlar, bolgeElenen, bolgeKirilim, modelCikti, ele };
}
