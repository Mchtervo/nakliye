/**
 * Kayıt öncesi son kalite kapısı (07.12.2026 patron şikâyeti):
 * "Parça iş, küçük iş, 40 ayak, frigo, şehirleri karıştırıyor."
 *
 * AI'ın yazdığı aracTipi ("tır") rota satırındaki "10 TEKER / 40 AYAK" bilgisini
 * ezmesin diye kararı önce ilanın KENDİ satırına bakarak veririz.
 */
import { kamyonSinifiMi } from "@/lib/arac";
import { illeriBul, sadelestir } from "@/lib/iller";
import { cepTelefonlariCikar } from "@/lib/kaynaklar/onFiltre";
import { rotaAyniSatirdaMi, rotaSatirSayisi } from "@/lib/kaynaklar/rotaDogrula";
import { AVRUPA_YAKASI_ACIK, istanbulYakaBul } from "@/lib/istanbulYaka";

/** Satırın kendisinde tır işareti (AI'ın aracTipi değil). */
const TIR_SATIR = /(^|\s)(tir|tira|tirlar\w*|dorse\w*|cekici\w*|treyler\w*|13 ?60|1360|14 ?60|1460|uzun)(\s|$)/;
/** Frigo yanında tır alternatifi varsa ("kapalı veya frigo", "tente/frigo olur") kabul. */
const FRIGO = /(^|\s)(frigo\w*|frigorifik\w*|thermo ?king|termo ?king|soguk zincir|\d+ derece)(\s|$)/;
const FRIGO_DISI_ALTERNATIF = /(^|\s)(tente\w*|tentel\w*|acik|kapali|sal|kapakli)(\s|$)/;
/** "tır kısa", "kısa dorse", "kısa araç" — uzun (13.60) alternatifi yoksa. */
const KISA = /(^|\s)kisa(\s|$)/;
/** "3 metre kapalı araç", "8 mt" — 13 metreden kısa kasa. */
const KISA_METRE = /(^|\s)([1-9]|1[0-2])( [0-9]{1,2})? ?(metre|mt|m) (kapali|acik|arac\w*|kasa|kamyon\w*|\d{1,2}( \d{1,2})? ton)(\s|$)/;
const KK_AYAK = /(^|\s)(k ayak|40 ?ayak|kirk ?ayak)(\s|$)/;
/** Satır sonunda "9 METRE" — kasa boyu (yük boyu değil; "8 metre boru" satır sonunda değil). */
const KISA_METRE_SON = /(^|\s)([1-9]|1[0-2]) ?(metre|mt)\s*$/;
/** Dökme / damper işi — tenteli tıra uymaz (09.12 denetimi: çöpün %57'si). */
/** "dökme" tek başına değil (dökme mısır 4 sıra çuval çevrilir = tenteli iş); dökme maden/kömür/taş/kum/pancar = damper. */
const DAMPER = /(^|\s)(damper\w*|danper\w*|dokme (maden\w*|komur\w*|kum\w*|cakil\w*|micir\w*|tas\w*|klinker\w*|kul\w*|curuf\w*|pancar\w*|seker pancar\w*|toprak\w*))(\s|$)/;
const MADEN_SINIRSIZ = /(maden|komur|klinker|pancar|kum|cakil|micir)\w* .*(sinirsiz|tonaj basar|tonaj serbest)|(sinirsiz|tonaj basar)\w* .*(maden|komur|klinker|kum|cakil|micir)/;
const TENTE_ALT = /(^|\s)(tente\w*|tentel\w*|acik|kapali|13 ?60|1360|sal|kapakli)(\s|$)/;
/** Boş araç / yer ilanı: yük değil, araç sahibi yer arıyor. */
const YER_VAR = /(^|\s)(palet )?yer(im|imiz)? var(\s|$)/;
/** Başlıkta hafif / parça işareti ("HAFİF TONAJ 0-2 TON"). */
const BASLIK_PARCA = /(hafif tonaj|(^|\s)0 [1-8] ton(\s|$))/;
const SATILIK = /(^|\s)(satilik|satiyorum|kiralik)(\s|$)/;
const YUK_KELIME = /(^|\s)(yuk\w*|nakliye\w*|sevkiyat\w*|tasima\w*)(\s|$)/;

function satirlar(hamMetin: string): string[] {
  return hamMetin
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Liste başlığı: ilanın satırından önceki (en çok 5) satır; satır bilinmiyorsa ilk 4 satır.
 * Birden çok firmanın birleşik mesajında (en az 2 farklı telefon) başlık, ilanın üstündeki en yakın
 * telefon satırından (o satır dahil) başlar: başka firmanın "0.2 TON" / "HAFİF TONAJ" satırı alttaki
 * tır ilanına başlık sayılmaz (13.12 #145104 Afyon→Uşak). Tek telefonlu listede eski davranış sürer.
 */
export function baslikMetni(hamMetin: string, ilgiliSatir: string | null): string {
  const l = satirlar(hamMetin);
  const i = ilgiliSatir ? l.findIndex((x) => x.includes(ilgiliSatir.trim())) : -1;
  if (i <= 0) return l.slice(0, 4).join(" ");
  let bas = 0;
  if (cepTelefonlariCikar(hamMetin).length >= 2) {
    for (let k = i - 1; k >= 0; k--) {
      if (cepTelefonlariCikar(l[k]).length > 0) {
        bas = k;
        break;
      }
    }
  }
  return l.slice(bas, i).slice(0, 5).join(" ");
}

/** Rota satırının altındaki ayrıntı satırları ("1 palet 500kg", "3 metre kapalı araca") — il geçen satıra kadar, en çok 3. */
export function detaySatirlari(
  hamMetin: string,
  ilgiliSatir: string | null,
  rotaIller: (string | null | undefined)[] = []
): string {
  if (!ilgiliSatir) return "";
  const l = satirlar(hamMetin);
  const i = l.findIndex((x) => x.includes(ilgiliSatir.trim()));
  if (i < 0) return "";
  const out: string[] = [];
  for (let k = i + 1; k < l.length && out.length < 3; k++) {
    // Yalnız aynı ilanın illerini (ör. varış ilçesi "Sungurlu") yazan satır devam satırıdır
    const satirIller = illeriBul(l[k]);
    if (satirIller.length > 0 && !satirIller.every((il) => rotaIller.includes(il))) break;
    out.push(l[k]);
  }
  return out.join(" ");
}

const PARCA_DETAY = /(^|\s)(([1-9]|1[0-5]) (adet )?(palet\w*|plt)|koli\w*|parca|parsiyel|\d{2,4} ?kg)(\s|$)/;

/** Uzun / standart tırın açıkça yazıldığı kelimeler. */
const UZUN_TIR = /(^|\s)(uzun|13 ?60|1360|tente\w*|acik kapali|kapali acik)(\s|$)/;
const FARK_ETMEZ = /(^|\s)(fark ?etmez|farketmez|hepsi olur|hepsi uyar)(\s|$)/;
const OZEL_KASA = /(^|\s)(kisa\w*|damper\w*|danper\w*|dokme|frigo\w*|frigorifik\w*|thermo\w*|termo\w*|lowbed\w*|silobas\w*|tanker\w*|akordion|kirkayak\w*|hafriyat\w*)(\s|$)/;

/**
 * İlanın KENDİ satırı standart tırı kabul ediyor mu? Yapay zekânın araç etiketi (damper, kısa dorse)
 * listedeki komşu satırdan bulaşmış olabilir; satırın yazdığı esas alınır (28.12 denetimi):
 *  - "Düzce - Afyon uzun tır" (listenin gerisi damperli) → evet
 *  - "KÜTAHYA ➜ KAYSERİ" + alt satır "13.60 UZUN – KISA / DAMPER FARK ETMEZ" → evet
 *  - Liste başlığı "Kısa Dorse, Uzun Dorse Farketmez", satırda araç yok → evet
 */
export function satirStandartTirMi(
  hamMetin: string,
  ilgiliSatir: string | null,
  rotaIller: (string | null | undefined)[]
): boolean {
  if (!ilgiliSatir) return false;
  const satir = sadelestir(ilgiliSatir);
  const uygun = (t: string) =>
    (UZUN_TIR.test(t) && FARK_ETMEZ.test(t)) || /(^|\s)(acik kapali damper\w*|kapali acik damper\w*|kisa uzun|uzun kisa)(\s|$)/.test(t);
  if (OZEL_KASA.test(satir) || kamyonSinifiMi(satir)) return uygun(satir);
  if (/(^|\s)(uzun|13 ?60|1360|tente\w*)(\s|$)/.test(satir)) return true;
  const detay = sadelestir(detaySatirlari(hamMetin, ilgiliSatir, rotaIller));
  if (OZEL_KASA.test(detay) || kamyonSinifiMi(detay)) return uygun(detay);
  if (/(^|\s)tir(\s|$)/.test(satir)) return true;
  return satirlar(hamMetin).slice(0, 4).some((x) => uygun(sadelestir(x)));
}

/** Satır (ya da tek ilanlık kısa metin) tır dışı araç istiyor mu? Sebep döner. */
export function satirAracRedSebebi(satirHam: string, tumMetin?: string | null): string | null {
  const s = sadelestir(satirHam);
  if (!s) return null;
  const tir = TIR_SATIR.test(s);
  if (!tir && (kamyonSinifiMi(s) || KK_AYAK.test(s))) return "kamyon / 10 teker / 40 ayak";
  // "13.60 açık kapalı tırlara, kısa dorselere de olur" → uzun kabul; yalnız "TIR KISA" diyen elenir
  const uzunVar = (t: string) => /(uzun|13 ?60|1360|14 ?60|1460)/.test(t);
  // "TIR Açık / Kısa dorse uyar" → kısa yalnız seçenek
  const kisaSecenek = tir && /(^|\s)kisa( dorse\w*)?( da| de)? (uyar|olur|olabilir|fark ?etmez)(\s|$)/.test(s);
  if (KISA.test(s) && !kisaSecenek && !uzunVar(s) && !uzunVar(sadelestir(tumMetin ?? ""))) return "kısa dorse";
  if (!tir && KISA_METRE.test(s)) return "küçük kasa (metre)";
  if (!tir && satirHam.split(/\n+/).some((x) => KISA_METRE_SON.test(sadelestir(x)))) return "küçük kasa (metre)";
  if ((DAMPER.test(s) || MADEN_SINIRSIZ.test(s)) && !TENTE_ALT.test(s.replace(DAMPER, " "))) return "damper / dökme";
  if (YER_VAR.test(s)) return "boş araç / yer ilanı";
  if (FRIGO.test(s) && !FRIGO_DISI_ALTERNATIF.test(s.replace(FRIGO, " "))) return "frigo";
  return null;
}

/**
 * Kayda alınmaması gereken ilan → sebep; uygunsa null.
 * @param ilgiliSatir İlanın rota satırı (bulunamadıysa null)
 */
export function kaliteRedSebebi(
  ilan: {
    cikisIl?: string | null;
    varisIl?: string | null;
    nereden?: string | null;
    nereye?: string | null;
    aracTipiKod?: string | null;
  },
  hamMetin: string,
  ilgiliSatir: string | null
): string | null {
  // 1) Şehir içi / aynı il ("Ankara Gölbaşı - Sincan", "Kemalpaşa - Dikili")
  if (ilan.cikisIl && ilan.varisIl && ilan.cikisIl === ilan.varisIl) return "aynı il içi";

  const sadeTum = sadelestir(hamMetin);
  // 2) Satılık / kiralık ilanı (su ısıtıcı, araç satışı…)
  if (SATILIK.test(sadeTum) && !YUK_KELIME.test(sadeTum)) return "satılık ilanı";

  // 3) Liste mesajında çıkış ve varış aynı satırda/blokta değilse güzergâh uydurulmuş olabilir
  const liste = rotaSatirSayisi(hamMetin) >= 2;
  if (liste && !rotaAyniSatirdaMi(ilan.nereden ?? null, ilan.nereye ?? null, hamMetin)) {
    return "liste mesajında güzergâh doğrulanamadı";
  }

  // 4) Araç: önce ilanın kendi satırı, tek ilanlık kısa mesajda bütün metin
  const detay = detaySatirlari(hamMetin, ilgiliSatir, [ilan.cikisIl, ilan.varisIl]);
  const kontrol = ilgiliSatir
    ? `${ilgiliSatir} ${detay}`.trim()
    : !liste && hamMetin.length < 600
      ? hamMetin
      : null;
  if (kontrol) {
    const red = satirAracRedSebebi(kontrol, hamMetin);
    if (red) return red;
  }
  // İlanın alt satırı "1 palet 500kg / koli" → parça yük (tek ilanlık mesajda da)
  if (detay && PARCA_DETAY.test(sadelestir(detay))) return "parça (alt satır)";
  // Yön ters: "Aydın Çine çıkışlı Afyon için" ama ilan Afyon→Aydın
  const yon = yonTersMi(ilan.cikisIl, ilan.varisIl, ilgiliSatir ?? (hamMetin.length < 600 ? hamMetin : ""));
  if (yon) return yon;
  // Avrupa yakası: rota satırı ya da alt satırları Avrupa semti söylüyorsa (AI'ın semtine güvenme)
  if (!AVRUPA_YAKASI_ACIK && (ilan.cikisIl === "İstanbul" || ilan.varisIl === "İstanbul")) {
    // Rota satırı Anadolu yakası diyorsa alt satır listenin başka işidir
    // (28.12: "SULTANBEYLİ TIR / ESENYURT TIR", "İST.ANADOLU / İST.AVRUPA" temiz satır da eleniyordu)
    const satirAnadolu = ilgiliSatir !== null && (istanbulYakaBul(ilgiliSatir) === "ANADOLU" || /anadolu/.test(sadelestir(ilgiliSatir)));
    for (const parca of [ilgiliSatir ?? "", satirAnadolu ? "" : detay]) {
      if (parca && istanbulYakaBul(parca) === "AVRUPA" && !/anadolu/i.test(sadelestir(parca))) return "İstanbul Avrupa yakası";
    }
  }
  // 5) Başlık "FRİGO TIR" diyor, satır başka tip söylemiyorsa frigo listesi
  const baslik = sadelestir(baslikMetni(hamMetin, ilgiliSatir));
  if (BASLIK_PARCA.test(baslik)) return "parça / hafif tonaj (başlık)";
  const satirSadeB = sadelestir(ilgiliSatir ?? "");
  // "DAMPERLİ SEVKİYATLARI" başlığı altında "KAYSERİ >>>> BURSA TIR" satırı tır işidir
  if ((DAMPER.test(baslik) || MADEN_SINIRSIZ.test(baslik)) && !TIR_SATIR.test(satirSadeB) && !TENTE_ALT.test(`${baslik.replace(DAMPER, " ")} ${satirSadeB}`)) {
    return "damper / dökme (başlık)";
  }
  if (FRIGO.test(baslik) && !FRIGO_DISI_ALTERNATIF.test(baslik.replace(FRIGO, " "))) {
    const satirSade = sadelestir(ilgiliSatir ?? "");
    if (!FRIGO_DISI_ALTERNATIF.test(satirSade)) return "frigo listesi";
  }
  if (ilan.aracTipiKod === "FRIGO") {
    const satirSade = sadelestir(kontrol ?? "");
    if (!FRIGO_DISI_ALTERNATIF.test(satirSade.replace(FRIGO, " "))) return "frigo";
  }
  return null;
}

/**
 * Güçlü yön işaretlerine bakar: "<yer> çıkışlı" çıkıştır, "<yer> için / teslim" varıştır.
 * İşaretli yer ilanın ters ucuna çözülüyorsa sebep döner.
 */
export function yonTersMi(
  cikisIl: string | null | undefined,
  varisIl: string | null | undefined,
  metin: string
): string | null {
  if (!cikisIl || !varisIl || cikisIl === varisIl || !metin) return null;
  const sade = sadelestir(metin);
  // "aydin cine cikisli" → işaretten önceki en çok 2 kelime
  for (const m of sade.matchAll(/((?:\S+ ){1,2})cikisli/g)) {
    const iller = illeriBul(m[1]);
    if (iller.includes(varisIl) && !iller.includes(cikisIl)) return "yön ters (çıkışlı)";
  }
  for (const m of sade.matchAll(/((?:\S+ ){1,2})(icin|teslim)(\s|$)/g)) {
    const iller = illeriBul(m[1]);
    if (iller.includes(cikisIl) && !iller.includes(varisIl)) return "yön ters (için)";
  }
  return null;
}
