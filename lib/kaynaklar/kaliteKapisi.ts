/**
 * Kayıt öncesi son kalite kapısı (07.12.2026 patron şikâyeti):
 * "Parça iş, küçük iş, 40 ayak, frigo, şehirleri karıştırıyor."
 *
 * AI'ın yazdığı aracTipi ("tır") rota satırındaki "10 TEKER / 40 AYAK" bilgisini
 * ezmesin diye kararı önce ilanın KENDİ satırına bakarak veririz.
 */
import { kamyonSinifiMi } from "@/lib/arac";
import { illeriBul, sadelestir } from "@/lib/iller";
import { rotaAyniSatirdaMi, rotaSatirSayisi } from "@/lib/kaynaklar/rotaDogrula";

/** Satırın kendisinde tır işareti (AI'ın aracTipi değil). */
const TIR_SATIR = /(^|\s)(tir|tira|tirlar\w*|dorse\w*|cekici\w*|treyler\w*|13 ?60|1360|14 ?60|1460|uzun)(\s|$)/;
/** Frigo yanında tır alternatifi varsa ("kapalı veya frigo", "tente/frigo olur") kabul. */
const FRIGO = /(^|\s)(frigo\w*|frigorifik\w*|thermo ?king|termo ?king|soguk zincir|\d+ derece)(\s|$)/;
const FRIGO_DISI_ALTERNATIF = /(^|\s)(tente\w*|tentel\w*|acik|kapali|sal|kapakli)(\s|$)/;
/** "tır kısa", "kısa dorse", "kısa araç" — uzun (13.60) alternatifi yoksa. */
const KISA = /(^|\s)kisa(\s|$)/;
/** "3 metre kapalı araç", "8 mt" — 13 metreden kısa kasa. */
const KISA_METRE = /(^|\s)([1-9]|1[0-2])( [0-9]{1,2})? ?(metre|mt|m) (kapali|acik|arac\w*|kasa|kamyon\w*|\d{1,2}( \d{1,2})? ton)(\s|$)/;
const KK_AYAK = /(^|\s)k ayak(\s|$)/;
const SATILIK = /(^|\s)(satilik|satiyorum|kiralik)(\s|$)/;
const YUK_KELIME = /(^|\s)(yuk\w*|nakliye\w*|sevkiyat\w*|tasima\w*)(\s|$)/;

function satirlar(hamMetin: string): string[] {
  return hamMetin
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Liste başlığı: ilanın satırından önceki (en çok 5) satır; satır bilinmiyorsa ilk 4 satır. */
function baslikMetni(hamMetin: string, ilgiliSatir: string | null): string {
  const l = satirlar(hamMetin);
  const i = ilgiliSatir ? l.findIndex((x) => x.includes(ilgiliSatir.trim())) : -1;
  const ust = i > 0 ? l.slice(0, i) : l.slice(0, 4);
  return ust.slice(0, 5).join(" ");
}

/** Rota satırının altındaki ayrıntı satırları ("1 palet 500kg", "3 metre kapalı araca") — il geçen satıra kadar, en çok 3. */
export function detaySatirlari(hamMetin: string, ilgiliSatir: string | null): string {
  if (!ilgiliSatir) return "";
  const l = satirlar(hamMetin);
  const i = l.findIndex((x) => x.includes(ilgiliSatir.trim()));
  if (i < 0) return "";
  const out: string[] = [];
  for (let k = i + 1; k < l.length && out.length < 3; k++) {
    if (illeriBul(l[k]).length > 0) break;
    out.push(l[k]);
  }
  return out.join(" ");
}

const PARCA_DETAY = /(^|\s)(([1-9]|1[0-5]) (adet )?(palet\w*|plt)|koli\w*|parca|parsiyel|\d{2,4} ?kg)(\s|$)/;

/** Satır (ya da tek ilanlık kısa metin) tır dışı araç istiyor mu? Sebep döner. */
export function satirAracRedSebebi(satirHam: string, tumMetin?: string | null): string | null {
  const s = sadelestir(satirHam);
  if (!s) return null;
  const tir = TIR_SATIR.test(s);
  if (!tir && (kamyonSinifiMi(s) || KK_AYAK.test(s))) return "kamyon / 10 teker / 40 ayak";
  // "13.60 açık kapalı tırlara, kısa dorselere de olur" → uzun kabul; yalnız "TIR KISA" diyen elenir
  const uzunVar = (t: string) => /(uzun|13 ?60|1360|14 ?60|1460)/.test(t);
  if (KISA.test(s) && !uzunVar(s) && !uzunVar(sadelestir(tumMetin ?? ""))) return "kısa dorse";
  if (!tir && KISA_METRE.test(s)) return "küçük kasa (metre)";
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
  const detay = detaySatirlari(hamMetin, ilgiliSatir);
  const kontrol = ilgiliSatir
    ? `${ilgiliSatir} ${detay}`.trim()
    : !liste && hamMetin.length < 600
      ? hamMetin
      : null;
  if (kontrol) {
    const red = satirAracRedSebebi(kontrol, hamMetin);
    if (red) return red;
  }
  // Liste ilanının alt satırı "1 palet 500kg / koli" → parça yük
  if (liste && detay && PARCA_DETAY.test(sadelestir(detay))) return "parça (alt satır)";
  // 5) Başlık "FRİGO TIR" diyor, satır başka tip söylemiyorsa frigo listesi
  const baslik = sadelestir(baslikMetni(hamMetin, ilgiliSatir));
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
