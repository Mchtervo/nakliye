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

const CIKIS_FIIL = /\b(yukler|yuklenir|yuklenecek|yukleme|yuklemeli|cikis|cikisli|sarar|sarim|dolum)\b/;
const VARIS_FIIL = /\b(iner|indirir|indirme|indirilecek|bosaltir|bosaltma|bosaltmali|bosaltilacak|teslim|teslimat|varis|varisli)\b/;
const CIKIS_SONRA_FIIL = /^(yukler|yuklenir|yuklenecek|yuklemeli|cikisli|sarar)\b/;
const VARIS_SONRA_FIIL = /^(iner|indirir|indirilecek|bosaltir|bosaltmali|teslim|teslimat|varisli)\b/;
const CIKIS_ONEK_ETIKET = /\b(nereden|yukleme(?:\s+yeri)?|cikis(?:\s+yeri)?|sarim|dolum)\s*$/;
const VARIS_ONEK_ETIKET = /\b(nereye|bosaltma(?:\s+yeri)?|indirme(?:\s+yeri)?|teslim(?:at)?(?:\s+yeri)?|varis(?:\s+yeri)?)\s*$/;
const CIKIS_EKLERI = ["ndan", "nden", "dan", "den", "tan", "ten"] as const;
const VARIS_EKLERI = ["ya", "ye", "na", "ne", "a", "e"] as const;

/**
 * Kelimenin sonunda (veya hemen sağındaki ayrı yazılmış ekte: "ankara dan", "izmir e")
 * gerçekten yer adına eklenmiş -dan/-den (çıkış) veya -a/-e/-ya/-ye (varış) eki var mı?
 */
function yerEkiBul(
  kelime: string,
  oncekiKelime: string | null,
  sonrakiKelime: string | null,
  beklenenIl: string
): "cikis" | "varis" | null {
  if (sonrakiKelime) {
    if ((CIKIS_EKLERI as readonly string[]).includes(sonrakiKelime) && ilBul(kelime) === beklenenIl) {
      return "cikis";
    }
    if ((VARIS_EKLERI as readonly string[]).includes(sonrakiKelime) && ilBul(kelime) === beklenenIl) {
      return "varis";
    }
  }
  // Önceki kelime zaten ilin kendisiyse ("DÜZCE YIĞILCA", "Eskişehir Mahmudiye") ikili bakılmaz: ilçe adının son
  // hecesi "-a / -ye" eki sanılıp yön ters çevriliyordu (29.12: Düzce Yığılca → Ankara, Ankara → Düzce yazıldı).
  const adaylar = oncekiKelime && !ilBul(oncekiKelime) ? [`${oncekiKelime} ${kelime}`, kelime] : [kelime];
  for (const aday of adaylar) {
    for (const ek of CIKIS_EKLERI) {
      if (!aday.endsWith(ek)) continue;
      const kok = aday.slice(0, -ek.length);
      if (kok.length >= 3 && ilBul(kok) === beklenenIl) return "cikis";
    }
    for (const ek of VARIS_EKLERI) {
      if (!aday.endsWith(ek)) continue;
      const kok = aday.slice(0, -ek.length);
      const minKok = ek.length === 1 ? 4 : 3;
      if (kok.length >= minKok && ilBul(kok) === beklenenIl) return "varis";
    }
  }
  return null;
}

function yerIndeksleriniBul(
  kelimeler: string[],
  ilkIl: string,
  sonIl: string
): { ilkBas: number; ilkBit: number; ikinciBas: number; ikinciBit: number } | null {
  let ilkBas = -1;
  let ilkBit = -1;
  let ikinciBas = -1;
  let ikinciBit = -1;
  for (let i = 0; i < kelimeler.length; i++) {
    const tekIl = ilBul(kelimeler[i]);
    const ciftIl = !tekIl && i > 0 && !ilBul(kelimeler[i - 1]) ? ilBul(`${kelimeler[i - 1]} ${kelimeler[i]}`) : null;
    const il = tekIl || ciftIl;
    if (!il) continue;
    const bas = ciftIl ? i - 1 : i;
    if (il === ilkIl && ikinciBit < 0) {
      if (ilkBas < 0) ilkBas = bas;
      ilkBit = i;
    } else if (il === sonIl && ilkBit >= 0 && ikinciBit < 0) {
      ikinciBas = bas;
      ikinciBit = i;
    }
  }
  return ilkBit >= 0 && ikinciBit >= 0 ? { ilkBas, ilkBit, ikinciBas, ikinciBit } : null;
}

/**
 * İki yerin rollerini (çıkış vs varış) hem ÖNEK etiketlerinden ("YÜKLEME : X / BOŞALTMA : Y",
 * "BOŞALTMA ANKARA YÜKLEME İZMİR") hem SONEK/FİİL kalıplarından ("X'den Y'ye", "Y iner X yükler",
 * "Y teslim X çıkışlı") birbirine karıştırmadan çözümler.
 */
function ciftYerRolCoz(
  kelimeler: string[],
  idx: { ilkBas: number; ilkBit: number; ikinciBas: number; ikinciBit: number },
  ilkIl: string,
  sonIl: string
): { ilkRol: "cikis" | "varis" | null; ikinciRol: "cikis" | "varis" | null } {
  const solOnMetin = kelimeler.slice(Math.max(0, idx.ilkBas - 3), idx.ilkBas).join(" ");
  const ortaMetin = kelimeler.slice(idx.ilkBit + 1, idx.ikinciBas).join(" ");
  const sagSonMetin = kelimeler.slice(idx.ikinciBit + 1, Math.min(kelimeler.length, idx.ikinciBit + 4)).join(" ");

  let ilkRol = yerEkiBul(
    kelimeler[idx.ilkBit]!,
    idx.ilkBit > 0 ? kelimeler[idx.ilkBit - 1]! : null,
    kelimeler[idx.ilkBit + 1] ?? null,
    ilkIl
  );
  let ikinciRol = yerEkiBul(
    kelimeler[idx.ikinciBit]!,
    idx.ikinciBit > 0 ? kelimeler[idx.ikinciBit - 1]! : null,
    kelimeler[idx.ikinciBit + 1] ?? null,
    sonIl
  );

  // 1) İlk yerin hemen solundaki önek etiketi ("YÜKLEME : ANKARA" veya "BOŞALTMA : ANKARA") kesin birinci yere aittir!
  if (!ilkRol) {
    if (CIKIS_ONEK_ETIKET.test(solOnMetin)) ilkRol = "cikis";
    else if (VARIS_ONEK_ETIKET.test(solOnMetin)) ilkRol = "varis";
  }

  // 2) İkinci yerin hemen sağındaki fiil/sıfat ("... KONYA YÜKLER", "... BAŞKENT OSB ÇIKIŞLI", "... ADANA İNDİRİR") kesin ikinci yere aittir!
  if (!ikinciRol) {
    if (CIKIS_FIIL.test(sagSonMetin) && !VARIS_FIIL.test(sagSonMetin)) ikinciRol = "cikis";
    else if (VARIS_FIIL.test(sagSonMetin) && !CIKIS_FIIL.test(sagSonMetin)) ikinciRol = "varis";
  }

  // 3) İki yerin arasındaki kelimeler (ortaMetin):
  // - Eğer solOnMetin önek etiketliyse VE sagSonMetin'de fiil yoksa -> ortaMetin ikinci yerin ÖNEK etiketidir ("BOŞALTMA ANKARA YÜKLEME İZMİR")!
  // - Eğer ortaMetin çekimli son-fiil ile başlıyorsa ("BURSA İNER KONYA...") -> ilk yerin SONEK fiilidir!
  if (ortaMetin) {
    const onEkTarzi = Boolean(
      (CIKIS_ONEK_ETIKET.test(solOnMetin) || VARIS_ONEK_ETIKET.test(solOnMetin)) &&
        !CIKIS_FIIL.test(sagSonMetin) &&
        !VARIS_FIIL.test(sagSonMetin)
    );
    if (onEkTarzi) {
      if (!ikinciRol) {
        if (CIKIS_ONEK_ETIKET.test(ortaMetin) || CIKIS_FIIL.test(ortaMetin)) ikinciRol = "cikis";
        else if (VARIS_ONEK_ETIKET.test(ortaMetin) || VARIS_FIIL.test(ortaMetin)) ikinciRol = "varis";
      }
    } else {
      if (!ilkRol) {
        if (CIKIS_SONRA_FIIL.test(ortaMetin) || (CIKIS_FIIL.test(ortaMetin) && !VARIS_FIIL.test(ortaMetin) && ikinciRol === "varis")) {
          ilkRol = "cikis";
        } else if (VARIS_SONRA_FIIL.test(ortaMetin) || (VARIS_FIIL.test(ortaMetin) && !CIKIS_FIIL.test(ortaMetin) && ikinciRol === "cikis")) {
          ilkRol = "varis";
        }
      }
      // İlk yer zaten sonek/ek aldıysa ve ortaMetin'in sonunda ikinci yerin önek etiketi varsa ("Ankara'dan boşaltma İzmir")
      if (!ikinciRol && ilkRol) {
        if (CIKIS_ONEK_ETIKET.test(ortaMetin)) ikinciRol = "cikis";
        else if (VARIS_ONEK_ETIKET.test(ortaMetin)) ikinciRol = "varis";
      }
      // Hâlâ ilkRol boşsa ve ikinci yerin sonunda hiçbir rol yoksa ("BOŞALTMA : İZMİR" ortada, başta etiket yok: "ANKARA BOŞALTMA İZMİR" vs "BURSA TESLİM ANKARA ÇIKIŞLI")
      if (!ilkRol && !ikinciRol) {
        if (CIKIS_ONEK_ETIKET.test(ortaMetin) && !CIKIS_SONRA_FIIL.test(ortaMetin)) ikinciRol = "cikis";
        else if (VARIS_ONEK_ETIKET.test(ortaMetin) && !VARIS_SONRA_FIIL.test(ortaMetin)) ikinciRol = "varis";
      }
    }
  }

  return { ilkRol, ikinciRol };
}

/**
 * Aynı satırda iki il geçtiğinde Türkçe çekim eklerine, önek etiketlerine ve yükleme/boşaltma fiillerine
 * bakarak ters yazılmış rotaları ("İzmir'e Ankara'dan", "Boşaltma Bursa Yükleme Konya",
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

  const { ilkRol, ikinciRol } = ciftYerRolCoz(kelimeler, idx, ilkIl, sonIl);
  if (ikinciRol === "cikis" && ilkRol !== "cikis") {
    return { cikisIl: sonIl, varisIl: ilkIl };
  }
  if (ilkRol === "varis" && ikinciRol !== "varis") {
    return { cikisIl: sonIl, varisIl: ilkIl };
  }
  return { cikisIl: ilkIl, varisIl: sonIl };
}

/**
 * İki il AYRI satırlardaysa ve satırlardan biri yükleme / boşaltma işareti taşıyorsa yönü o satırdan çözer.
 * Bir satırda tek il + "yükleme/yükler/çıkışlı" → o il çıkış; "boşaltma/iner/teslim" → o il varış.
 */
export function satirBazliYon(metin: string, ilkIl: string, sonIl: string): { cikisIl: string; varisIl: string } | null {
  const satirlar = metin.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (satirlar.length < 2) return null;
  const rolBul = (il: string): "cikis" | "varis" | null | undefined => {
    const s = satirlar.filter((x) => {
      const iller = [...new Set(illeriBul(x))];
      return iller.length === 1 && iller[0] === il;
    });
    if (s.length !== 1) return undefined; // il tek başına tek bir satırda değil → bu yöntem karar vermez
    const y = yuklemeIfadesiVarMi(s[0]!);
    const i = indirmeIfadesiVarMi(s[0]!);
    return y && !i ? "cikis" : i && !y ? "varis" : null;
  };
  const a = rolBul(ilkIl);
  const b = rolBul(sonIl);
  if (a === undefined || b === undefined) return null;
  if ((a === "cikis" && b !== "cikis") || (b === "varis" && a !== "varis")) return { cikisIl: ilkIl, varisIl: sonIl };
  if ((b === "cikis" && a !== "cikis") || (a === "varis" && b !== "varis")) return { cikisIl: sonIl, varisIl: ilkIl };
  return null;
}

/**
 * Tek rotalı (2 illi) mesajda AÇIK yön işareti (-dan/-den, ok, YÜKLEME:/BOŞALTMA:, yükler/iner/teslim) varsa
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

  // Satır bazlı: "ANKARA GÖLBAŞI YÜKLEME / İSTANBUL SULTANBEYLİ" — işaret kendi satırındaki şehre aittir.
  // Düz metne çevirince "yükleme" alt satırdaki şehre yapışıp yönü ters çeviriyordu (04.12.2026 hatası).
  const satirYon = satirBazliYon(metin, ilkIl, sonIl);
  if (satirYon) return satirYon;

  // İki şehir aynı satırdaysa ("ŞİLE - SÖKE", "Kırşehir mucurdan Bursa") yalnız o satıra bak:
  // alt satırdaki tek başına "YÜKLEME / YÜKLER" ikinci şehre yapışıp yönü ters çevirmesin.
  const rotaSatiri = satirlaraBol(metin)
    // "İndirme Yeri : TUZLA+ERENLER" gibi çoklu boşaltma satırı rota satırı değildir
    .find((x) => { const il = illeriBul(x); return il.includes(ilkIl) && il.includes(sonIl) && !/[+&]/.test(x); });
  const sade = sadelestir(rotaSatiri ?? metin);
  const kelimeler = sade.split(" ").filter(Boolean);
  const idx = yerIndeksleriniBul(kelimeler, ilkIl, sonIl);
  if (!idx) return null;

  const { ilkRol, ikinciRol } = ciftYerRolCoz(kelimeler, idx, ilkIl, sonIl);
  if (ilkRol === "cikis" && ikinciRol !== "cikis") return { cikisIl: ilkIl, varisIl: sonIl };
  if (ikinciRol === "varis" && ilkRol !== "varis") return { cikisIl: ilkIl, varisIl: sonIl };
  if (ikinciRol === "cikis" && ilkRol !== "cikis") return { cikisIl: sonIl, varisIl: ilkIl };
  if (ilkRol === "varis" && ikinciRol !== "varis") return { cikisIl: sonIl, varisIl: ilkIl };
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

/** Eşleşen ilanların sonGorulme'sini mesajın paylaşıldığı ana çeker (yoksa şimdi); hiç geri almaz. */
export async function sonGorulmeleriYenile(
  idler: number[],
  zaman?: Date | null
): Promise<number> {
  if (idler.length === 0) return 0;
  const an = zaman && zaman.getTime() < Date.now() ? zaman : new Date();
  const r = await prisma.yukIlani.updateMany({
    where: { id: { in: idler }, sonGorulme: { lt: an } },
    data: { sonGorulme: an },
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
