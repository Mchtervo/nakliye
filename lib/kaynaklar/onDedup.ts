/**
 * AI çağrısından ÖNCE ucuz dedup: telefon + rota (il çifti).
 * Komisyoncu aynı listeyi saat başı atınca OpenAI'ye gitmeden elenir.
 */
import { prisma } from "@/lib/prisma";
import { ilBul, illeriBul, sadelestir } from "@/lib/iller";
import { DEDUP_PENCERE_MS } from "@/lib/kaynaklar/kaydet";
import {
  cepTelefonlariCikar,
  cepTelefonNormalize,
  cokluYuklemeBasligiMi,
  indirmeIfadesiVarMi,
  ortakBaglamSatirlari,
  rotaSatiriMi,
  satirlaraBol,
  yuklemeIfadesiVarMi,
} from "@/lib/kaynaklar/onFiltre";

export type HamRota = {
  cikisIl: string;
  varisIl: string;
  satir: string;
};

/** Metindeki cep telefonlarını 05xxxxxxxxx biçimine çevirir ("532 111 22 33", "0 (532)...", "0090..." dahil). */
export function telefonlariCikar(metin: string): string[] {
  return cepTelefonlariCikar(metin);
}

/** 05xxxxxxxxx biçimine çevir; geçersizse null. */
export function telefonNormalize(ham: string | null | undefined): string | null {
  return cepTelefonNormalize(ham);
}

/**
 * Mesajda İRT / irtibat / iletişim etiketiyle yazılan numarayı bul.
 * Paylaşanın (Telegram/FB/WA) numarası değil — ilandaki irtibat tercih edilir.
 */
export function irtibatTelefonuBul(metin: string): string | null {
  if (!metin) return null;

  // Kelime başı: "otel 05..." yanlış eşleşmesin; başında 0/+90/parantez olmasa da ("İRT NO: 532 123 45 67") yakalar.
  const etiket =
    /(?:^|[\s,;|/(\[{\n])(?:İRTİBAT|IRTIBAT|İRT|IRT|İLETİŞİM|ILETISIM|İLETISIM|TELEFON|TEL|GSM|CEP|WHATSAPP|WP|NUMARA|NO)(?:\s*(?:NO|NUMARA|TEL))?\s*[:：.\-]?\s*((?:(?:\+|00)?90[ \t.\-()]{0,3}|0[ \t.\-()]{0,2})?\(?0?(?:50[1567]|51[06]|53\d|54\d|55[1-9]|561)\)?(?:[ \t.\-]{0,2}\d){7})/gi;

  let m: RegExpExecArray | null;
  while ((m = etiket.exec(metin)) !== null) {
    const t = telefonNormalize(m[1]);
    if (t) return t;
  }

  return null;
}

const CIKIS_FIIL = /\b(yukler|yuklenir|yuklenecek|yukleme|yuklemeli|cikis|cikisli|sarar|sarim)\b/;
const VARIS_FIIL = /\b(iner|indirir|indirme|bosaltir|bosaltma|bosaltmali|teslim|teslimat)\b/;
const CIKIS_EKLERI = ["ndan", "nden", "dan", "den", "tan", "ten"] as const;
const VARIS_EKLERI = ["ya", "ye", "na", "ne", "a", "e"] as const;

/**
 * Kelimenin sonunda gerçekten yer adına eklenmiş -dan/-den (çıkış) veya -a/-e/-ya/-ye (varış)
 * eki var mı? ("konya", "antalya", "adana", "edirne" gibi kökün kendisi "ya/na/ne" ile biten
 * şehir adları ek sayılmaz — ek çıkarılınca geriye aynı ilin kökü kalmalıdır.)
 */
function yerEkiBul(kelime: string, oncekiKelime: string | null, beklenenIl: string): "cikis" | "varis" | null {
  const adaylar = oncekiKelime ? [`${oncekiKelime} ${kelime}`, kelime] : [kelime];
  for (const aday of adaylar) {
    for (const ek of CIKIS_EKLERI) {
      if (!aday.endsWith(ek)) continue;
      const kok = aday.slice(0, -ek.length);
      if (kok.length >= 3 && ilBul(kok) === beklenenIl) return "cikis";
    }
    for (const ek of VARIS_EKLERI) {
      if (!aday.endsWith(ek)) continue;
      const kok = aday.slice(0, -ek.length);
      const minKok = ek.length === 1 ? 5 : 3;
      if (kok.length >= minKok && ilBul(kok) === beklenenIl) return "varis";
    }
  }
  return null;
}

function yerIndeksleriniBul(kelimeler: string[], ilkIl: string, sonIl: string): { ilkIdx: number; ikinciIdx: number } | null {
  let ilkIdx = -1;
  let ikinciIdx = -1;
  for (let i = 0; i < kelimeler.length; i++) {
    const tekIl = ilBul(kelimeler[i]);
    const ciftIl = !tekIl && i > 0 ? ilBul(`${kelimeler[i - 1]} ${kelimeler[i]}`) : null;
    const il = tekIl || ciftIl;
    if (!il) continue;
    if (il === ilkIl && ikinciIdx < 0) ilkIdx = i;
    else if (il === sonIl && ikinciIdx < 0 && ilkIdx >= 0) ikinciIdx = i;
  }
  return ilkIdx >= 0 && ikinciIdx >= 0 ? { ilkIdx, ikinciIdx } : null;
}

/**
 * Aynı satırda iki il geçtiğinde Türkçe çekim eklerine ve yükleme/boşaltma fiillerine
 * bakarak ters yazılmış rotaları ("İzmir'e Ankara'dan", "Bursa teslim Konya yükleme",
 * "Gebze iner Ostim sarar") doğru yöne çevirir.
 */
export function satirYonuSec(
  satir: string,
  ilkIl: string,
  sonIl: string
): { cikisIl: string; varisIl: string } {
  if (/[→➡➜▶►👉]|->|=>/u.test(satir)) {
    return { cikisIl: ilkIl, varisIl: sonIl };
  }
  const sade = sadelestir(satir);
  const kelimeler = sade.split(" ").filter(Boolean);
  const idx = yerIndeksleriniBul(kelimeler, ilkIl, sonIl);
  if (!idx) return { cikisIl: ilkIl, varisIl: sonIl };

  const ilkEk = yerEkiBul(kelimeler[idx.ilkIdx], idx.ilkIdx > 0 ? kelimeler[idx.ilkIdx - 1] : null, ilkIl);
  const ikinciEk = yerEkiBul(kelimeler[idx.ikinciIdx], idx.ikinciIdx > 0 ? kelimeler[idx.ikinciIdx - 1] : null, sonIl);
  const ilkBolge = kelimeler.slice(0, idx.ikinciIdx).join(" ");
  const ikinciBolge = kelimeler.slice(idx.ikinciIdx).join(" ");

  const ilkCikis = ilkEk === "cikis" || CIKIS_FIIL.test(ilkBolge);
  const ilkVaris = ilkEk === "varis" || VARIS_FIIL.test(ilkBolge);
  const ikinciCikis = ikinciEk === "cikis" || CIKIS_FIIL.test(ikinciBolge);
  const ikinciVaris = ikinciEk === "varis" || VARIS_FIIL.test(ikinciBolge);

  if (!ilkCikis && ikinciCikis && !ikinciVaris) {
    return { cikisIl: sonIl, varisIl: ilkIl };
  }
  if (ilkVaris && !ilkCikis && !ikinciVaris && ikinciCikis) {
    return { cikisIl: sonIl, varisIl: ilkIl };
  }
  return { cikisIl: ilkIl, varisIl: sonIl };
}

/**
 * Tek rotalı (2 illi) mesajda AÇIK yön işareti (-dan/-den, ok, yükler/iner/teslim) varsa
 * kesin çıkış ve varış ilini döndürür; işaret yoksa null (modelin kararına dokunulmaz).
 */
export function acikYonBul(metin: string): { cikisIl: string; varisIl: string } | null {
  const iller = illeriBul(metin);
  if (iller.length !== 2 || iller[0] === iller[1]) return null;
  const [ilkIl, sonIl] = iller;

  const okEs = metin.match(/^([\s\S]*?)(?:\u25B6\uFE0F?|[→➡➜►👉]|->|=>)([\s\S]*)$/u);
  if (okEs) {
    const sol = illeriBul(okEs[1]);
    const sag = illeriBul(okEs[2]);
    if (sol.length === 1 && sag.length === 1 && sol[0] !== sag[0]) {
      return { cikisIl: sol[0], varisIl: sag[0] };
    }
  }

  const sade = sadelestir(metin);
  const kelimeler = sade.split(" ").filter(Boolean);
  const idx = yerIndeksleriniBul(kelimeler, ilkIl, sonIl);
  if (!idx) return null;

  const ilkEk = yerEkiBul(kelimeler[idx.ilkIdx], idx.ilkIdx > 0 ? kelimeler[idx.ilkIdx - 1] : null, ilkIl);
  const ikinciEk = yerEkiBul(kelimeler[idx.ikinciIdx], idx.ikinciIdx > 0 ? kelimeler[idx.ikinciIdx - 1] : null, sonIl);
  const ilkBolge = kelimeler.slice(0, idx.ikinciIdx).join(" ");
  const ikinciBolge = kelimeler.slice(idx.ikinciIdx).join(" ");

  const ilkCikis = ilkEk === "cikis" || CIKIS_FIIL.test(ilkBolge);
  const ilkVaris = ilkEk === "varis" || VARIS_FIIL.test(ilkBolge);
  const ikinciCikis = ikinciEk === "cikis" || CIKIS_FIIL.test(ikinciBolge);
  const ikinciVaris = ikinciEk === "varis" || VARIS_FIIL.test(ikinciBolge);

  if (ilkCikis && !ilkVaris && !ikinciCikis) return { cikisIl: ilkIl, varisIl: sonIl };
  if (!ilkCikis && ilkVaris && ikinciCikis && !ikinciVaris) return { cikisIl: sonIl, varisIl: ilkIl };
  if (!ilkCikis && ikinciCikis && !ikinciVaris) return { cikisIl: sonIl, varisIl: ilkIl };
  if (ilkCikis && !ilkVaris && ikinciVaris && !ikinciCikis) return { cikisIl: ilkIl, varisIl: sonIl };
  return null;
}

/**
 * AI'siz rota çiftleri. Satırda 2 il → çıkış/varış (ters Türkçe ek/fiil kontrolüyle).
 * Tek il + başlıkta ortak çıkış (ÇAN'DAN / MANİSA…) → ortak→varış.
 */
export function hamRotalariCikar(metin: string): HamRota[] {
  const satirlar = satirlaraBol(metin);
  if (satirlar.length === 0) return [];

  const yuklemeBaslikIl =
    satirlar
      .filter((s) => cokluYuklemeBasligiMi(s))
      .flatMap((s) => illeriBul(s))[0] || null;
  const baglamMetin = satirlar
    .filter((s) => !rotaSatiriMi(s) && !indirmeIfadesiVarMi(s))
    .join("\n");
  const baglamIller = illeriBul(baglamMetin);
  let aktifCikis = yuklemeBaslikIl || baglamIller[0] || null;

  const sonuc: HamRota[] = [];
  const gorulen = new Set<string>();

  for (const satir of satirlar) {
    if (!rotaSatiriMi(satir)) {
      if (cokluYuklemeBasligiMi(satir) || yuklemeIfadesiVarMi(satir)) {
        const bIl = illeriBul(satir)[0];
        if (bIl) aktifCikis = bIl;
      }
      continue;
    }
    const iller = illeriBul(satir);
    let cikis: string | null = null;
    let varis: string | null = null;
    const ciftBosaltma =
      iller.length >= 2 &&
      Boolean(aktifCikis) &&
      /[+&]/.test(satir) &&
      !/[-–—>➡→▶►👉]/u.test(satir.replace(/\b\d+\s*-\s*\d+\b/g, "")) &&
      !yuklemeIfadesiVarMi(satir);

    if (ciftBosaltma && aktifCikis) {
      cikis = aktifCikis;
      varis = iller[0];
    } else if (iller.length >= 2) {
      const yon = satirYonuSec(satir, iller[0], iller[iller.length - 1]);
      cikis = yon.cikisIl;
      varis = yon.varisIl;
    } else if (iller.length === 1 && aktifCikis && iller[0] !== aktifCikis) {
      cikis = aktifCikis;
      varis = iller[0];
    } else {
      continue;
    }

    // "Manisa → Esenyurt" ve "Manisa → Tuzla" aynı listede birbirini ezmesin diye yaka farkını anahtara kat
    const cIl = ilBul(cikis) || cikis;
    const vIl = ilBul(varis) || varis;
    if (!cIl || !vIl || cIl === vIl) continue;

    const istYaka =
      cIl === "İstanbul" || vIl === "İstanbul"
        ? /\b(esenyurt|ikitelli|hadimkoy|avcilar|beylikduzu|arnavutkoy|silivri|catalca|bagcilar|mahmutbey|yenibosna)\b/i.test(
            sadelestir(satir)
          )
          ? ":AVRUPA"
          : ""
        : "";
    const anahtar = `${cIl}|${vIl}${istYaka}`;
    if (gorulen.has(anahtar)) continue;
    gorulen.add(anahtar);
    sonuc.push({ cikisIl: cIl, varisIl: vIl, satir });
  }

  return sonuc;
}

async function rotaKayitliMi(
  cikisIl: string,
  varisIl: string,
  telefonlar: string[],
  sinir: Date
): Promise<{ id: number } | null> {
  // Mesajda telefon çıkarılamadıysa rastgele başka bir komisyoncunun ilanıyla eşleştirip yutma!
  if (telefonlar.length === 0) return null;

  const telFiltre =
    telefonlar.length === 1
      ? { telefon: telefonlar[0] }
      : { telefon: { in: telefonlar } };

  return prisma.yukIlani.findFirst({
    where: {
      cikisIl,
      varisIl,
      // Daha önce ELENDI yazılmış veya ALINDI / YUKE_DONDU olarak kapanmış bir kayıt, aynı komisyoncunun
      // sonradan aynı rotaya attığı yeni tır yükünü AI öncesi yutmasın!
      durum: { notIn: ["ELENDI", "YUKE_DONDU", "ALINDI"] },
      sonGorulme: { gte: sinir },
      ...telFiltre,
    },
    orderBy: { sonGorulme: "desc" },
    select: { id: true },
  });
}

/** Eşleşen ilanların sonGorulme'sini şimdiye çeker. */
export async function sonGorulmeleriYenile(
  idler: number[]
): Promise<number> {
  if (idler.length === 0) return 0;
  const r = await prisma.yukIlani.updateMany({
    where: { id: { in: idler } },
    data: { sonGorulme: new Date() },
  });
  return r.count;
}

export type AiOncesiSonuc =
  | {
      tur: "atla";
      /** Güncellenen YukIlani id'leri */
      yenilenen: number[];
      rotaSayisi: number;
    }
  | {
      tur: "ai";
      /** AI'ye gidecek metin (kısmi yeni rotalar veya tam) */
      metin: string;
      /** Zaten bilinen rotalar — sonGorulme güncelle */
      yenilenen: number[];
      yeniRota: number;
      eskiRota: number;
    };

/**
 * Mesaj AI'ye gitmeden önce:
 * - Tüm rotalar 48s kayıtlı → atla (AI yok)
 * - Kısmi yeni → sadece yeni satırlar + bağlam
 * - Rota çıkarılamadı / hepsi yeni → tam metin
 */
export async function aiOncesiHazirla(metin: string): Promise<AiOncesiSonuc> {
  const telefonlar = telefonlariCikar(metin);
  const rotalar = hamRotalariCikar(metin);
  const sinir = new Date(Date.now() - DEDUP_PENCERE_MS);

  if (rotalar.length === 0) {
    return { tur: "ai", metin, yenilenen: [], yeniRota: 0, eskiRota: 0 };
  }

  const yeni: HamRota[] = [];
  const yenilenen: number[] = [];

  for (const r of rotalar) {
    const kayit = await rotaKayitliMi(
      r.cikisIl,
      r.varisIl,
      telefonlar,
      sinir
    );
    if (kayit) yenilenen.push(kayit.id);
    else yeni.push(r);
  }

  if (yeni.length === 0) {
    return {
      tur: "atla",
      yenilenen: [...new Set(yenilenen)],
      rotaSayisi: rotalar.length,
    };
  }

  if (yeni.length === rotalar.length) {
    return {
      tur: "ai",
      metin,
      yenilenen: [],
      yeniRota: yeni.length,
      eskiRota: 0,
    };
  }

  // Kısmi: ortak bağlam + sadece yeni rota satırları
  const baglam = ortakBaglamSatirlari(metin);
  const parca = [
    ...baglam,
    baglam.length
      ? "(Yukarıdaki firma/telefon bu listedeki güzergahlar için ortaktır. Sadece YENİ satırlar.)"
      : null,
    ...yeni.map((r) => r.satir),
  ]
    .filter(Boolean)
    .join("\n");

  return {
    tur: "ai",
    metin: parca,
    yenilenen: [...new Set(yenilenen)],
    yeniRota: yeni.length,
    eskiRota: rotalar.length - yeni.length,
  };
}
