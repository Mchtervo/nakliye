import { prisma } from "@/lib/prisma";
import {
  BOS_BOLGE_KIRILIM,
  bolgeKirilimTopla,
  bosCozumEle,
  cozumEleTopla,
  GUVEN_MIN_KAYIT,
  mesajlariCozumle,
  type BolgeEleKirilim,
  type CozumEleSayac,
  type CozumFiltre,
  type CozulmusIlan,
  type MesajIlani,
} from "@/lib/ai/ilanCozumle";
import { butceMusaitMi } from "@/lib/ai/butce";
import { aiKapaliMi, aiKullanilabilir } from "@/lib/ai/istemci";
import { jevEsik, jevKullanilabilir, jevYukIlaniSkoru } from "@/lib/ai/jev";
import { AI_MAX_DENEME } from "@/lib/ai/modeller";
import {
  AYAR_ANAHTARLARI,
  aiTercihleriOku,
  ayarOku,
  ayarYaz,
  type AiTercihleri,
} from "@/lib/ayarlar";
import {
  aramaSorgulariUret,
  grubuDegerlendir,
  ilinBolgesi,
  koridorBaslikOnceligi,
  yukBasligiMi,
  type BolgeKodu,
} from "@/lib/bolgeler";
import {
  koridorIlKumesi,
  koridorTipiBelirle,
} from "@/lib/koridor";
import { yakaKaydaUygunMu } from "@/lib/istanbulYaka";
import { yukIlanlariniBildir } from "@/lib/bildirim/gonder";
import { yeniIlanSinir } from "@/lib/ilanTazelik";
import { kesintiMuafBaslangici } from "@/lib/ai/krediDurumu";
import { ilBul, illeriBul, sadelestir } from "@/lib/iller";
import { aiGeceMi, elemeArtir } from "@/lib/kaynaklar/elemeSayac";
import { kucukAracYukuMu } from "@/lib/arac";
import { araciUyuyorMu, ilgilileriSuz } from "@/lib/kaynaklar/filtre";
import { rotaSatiriniBul, rotaSatirSayisi } from "@/lib/kaynaklar/rotaDogrula";
import { grupOkumaArtir, grupOkumaToplu } from "@/lib/kaynaklar/grupOkumaSayac";
import { grupIstatistikleri } from "@/lib/kaynaklar/grupTemizlik";
import {
  elemeSebebi,
  gucluYukMu,
  METIN_HASH_PENCERE_MS,
  metinHashUret,
  rotaHashleri,
  telefonVarMi,
  yeniSatirlariSec,
} from "@/lib/kaynaklar/onFiltre";
import {
  aiOncesiHazirla,
  sonGorulmeleriYenile,
  telefonlariCikar,
} from "@/lib/kaynaklar/onDedup";
import { guvenliKirp } from "@/lib/metin";
import { ilanlariKaydet, type KaydedilenIlan } from "@/lib/kaynaklar/kaydet";
import { PARCA_YUK_ANAHTAR, parcaYukMu } from "@/lib/kaynaklar/parcaYuk";
import { WHATSAPP_GRUP, whatsappDavetleriniHasatEt } from "@/lib/kaynaklar/whatsapp";

export const TELEGRAM_UYE = "TELEGRAM_UYE";

/** İki grup araması arasındaki en kısa süre. */
const KESIF_ARALIGI_MS = 6 * 60 * 60 * 1000;
/** İlk kez okunan grupta geriye dönük alınacak mesaj sayısı. */
export const ILK_OKUMA_ADEDI = 20;
/** İkili bölme / çözümleme için ayrılan süre (tek çağrı timeout 60s). */
const COZUM_BUTCE_MS = 90_000;

/** Telegram hesabı bağlanmış mı (my.telegram.org anahtarları + oturum). */
export function telegramUyeKullanilabilir(): boolean {
  return Boolean(
    process.env.TELEGRAM_API_ID &&
      process.env.TELEGRAM_API_HASH &&
      process.env.TELEGRAM_SESSION
  );
}

// --- Okuma --------------------------------------------------------------

export type OkumaGorevi = {
  aktif: boolean;
  ilkOkumaAdedi: number;
  gruplar: {
    id: number;
    chatId: string;
    kullaniciAdi: string | null;
    sonMesajId: number | null;
  }[];
};

export async function okumaGoreviUret(limit = 5): Promise<OkumaGorevi> {
  const tercih = await aiTercihleriOku();
  if (!tercih.telegramUyeAcik) {
    return { aktif: false, ilkOkumaAdedi: ILK_OKUMA_ADEDI, gruplar: [] };
  }

  const kaynaklar = await prisma.ilanKaynagi.findMany({
    where: { tur: TELEGRAM_UYE, aktif: true, durum: "AKTIF" },
    orderBy: [{ sonTarama: { sort: "asc", nulls: "first" } }, { id: "asc" }],
    take: Math.max(1, Math.min(limit, 15)),
    select: { id: true, hedef: true, kullaniciAdi: true, sonMesajId: true },
  });

  return {
    aktif: true,
    ilkOkumaAdedi: ILK_OKUMA_ADEDI,
    gruplar: kaynaklar.map((k) => ({
      id: k.id,
      chatId: k.hedef,
      kullaniciAdi: k.kullaniciAdi,
      sonMesajId: k.sonMesajId,
    })),
  };
}

export type GelenGrup = {
  id: number;
  sonMesajId?: number | null;
  mesajlar: {
    mesajId?: number | null;
    metin: string;
    gonderenUserId?: string | null;
    /** Grupta paylaşıldığı an; 2 saatten eskisi kuyrukta atılır. */
    zaman?: Date | null;
  }[];
  hata?: string | null;
};

export type YutmaRaporu = {
  alinan: number;
  kuyruga: number;
  grup: number;
  /** AI'a hiç gönderilmeyenler; sebebiyle birlikte. */
  elenen: Record<string, number>;
  /** Satır hash ile atlanan rota satırı adedi. */
  satirAtlanan: number;
};

/**
 * Gruplardan gelen ham mesajları kuyruğa yazar; AI çalıştırmaz.
 * Tekrar, reklam ve bölge dışı mesajlar burada elenir — asıl maliyet
 * tasarrufu bu adımda yapılır, çünkü elenen mesaj hiç token harcamaz.
 *
 * Yakın tekrar: zaman penceresi değil SATIR HASH. Aynı listenin 8 kez
 * atılması yeni satır yoksa hiç AI çağrısı üretmez; yeni eklenen rota
 * satırı tek başına geçer.
 */
/**
 * Satır tekrarı penceresi. Eskiden 7 gündü: her gün aynı metinle paylaşılan yük ilk gün
 * 6 saat görünüp siliniyor, sonraki 7 gün her tekrarı "gördüm" diye atılıyordu
 * (23.11: 34.238 satır atlandı, 230 mesaj ilan oldu). İlan ömrü (6 saat) kadar tutulur.
 */
const SATIR_HASH_PENCERE_MS = Number(process.env.SATIR_HASH_SAAT || 6) * 60 * 60 * 1000;
const tazelemeZamani = new Map<string, number>();
const TAZELEME_ARALIK_MS = 15 * 60 * 1000;

/** Aynı mesaj için en çok 15 dk'da bir: kayıtlı rotaların son görülmesini yenile (AI yok). */
async function tekrarIlanlariTazele(metin: string, zaman?: Date | null): Promise<void> {
  const anahtar = metinHashUret(metin);
  const simdi = Date.now();
  // Eski mesajı yeniden okumak "yeniden paylaşıldı" demek değildir: ilan paylaşım saatiyle tazelenir
  const an = new Date(Math.min(simdi, zaman?.getTime() ?? simdi));
  if (simdi - an.getTime() > SATIR_HASH_PENCERE_MS) return;
  if (simdi - (tazelemeZamani.get(anahtar) ?? 0) < TAZELEME_ARALIK_MS) return;
  tazelemeZamani.set(anahtar, simdi);
  if (tazelemeZamani.size > 5000) {
    for (const [k, v] of tazelemeZamani) if (simdi - v > TAZELEME_ARALIK_MS) tazelemeZamani.delete(k);
  }
  try {
    const on = await aiOncesiHazirla(metin);
    if (on.yenilenen.length > 0) {
      await sonGorulmeleriYenile(on.yenilenen, an);
      return;
    }
    // Çok satırlı karma listelerde veya açık varışlı ("ANKARA YÜKLEMELİ") tek il ilanlarında
    // aiOncesiHazirla yenilenen döndüremeyebilir; telefon + il eşleşen aktif ilanları doğrudan tazele!
    const teller = telefonlariCikar(metin);
    const iller = [...new Set(illeriBul(metin))];
    if (teller.length > 0 && iller.length > 0) {
      await prisma.yukIlani.updateMany({
        where: {
          telefon: { in: teller },
          durum: { notIn: ["ARSIV", "ELENDI", "YUKE_DONDU", "ALINDI"] },
          sonGorulme: { gte: new Date(simdi - SATIR_HASH_PENCERE_MS), lt: an },
          OR: [{ cikisIl: { in: iller } }, { varisIl: { in: iller } }],
        },
        data: { sonGorulme: an },
      });
    }
  } catch {
    /* tazeleme isteğe bağlı: hata mesaj akışını durdurmasın */
  }
}

export async function mesajlariKuyrugaAl(
  gruplar: GelenGrup[],
  secenek: { sonTaramaYazma?: boolean } = {}
): Promise<YutmaRaporu> {
  const rapor: YutmaRaporu = {
    alinan: 0,
    kuyruga: 0,
    grup: 0,
    elenen: {},
    satirAtlanan: 0,
  };
  const ele = (sebep: string, n = 1) => {
    rapor.elenen[sebep] = (rapor.elenen[sebep] ?? 0) + n;
  };
  /** Daemon log: sayı yetmez, metnin ilk 100 karakteri. */
  const elemeOrnekLogla = (sebep: string, metin: string) => {
    const ornek = metin.replace(/\s+/g, " ").trim().slice(0, 100);
    console.log(`elenen ${sebep}: ${JSON.stringify(ornek)}`);
  };

  const tercih = await aiTercihleriOku();
  const hedefIller = new Set(koridorIlKumesi(tercih.koridorIller));

  // Bu turda görülen satır hash'leri (oturum içi). DB sorgusu mesaj bazında.
  const turIci = new Set<string>();
  const yeniHashler: string[] = [];

  for (const grup of gruplar) {
    const kaynak = await prisma.ilanKaynagi.findUnique({
      where: { id: grup.id },
      select: { id: true, tur: true, sonMesajId: true },
    });
    if (!kaynak || (kaynak.tur !== TELEGRAM_UYE && kaynak.tur !== WHATSAPP_GRUP && kaynak.tur !== "FACEBOOK_GRUP")) continue;

    rapor.grup += 1;
    rapor.alinan += grup.mesajlar.length;

    // Ön filtre öncesi tampon — budama konu dışı için
    if (grup.mesajlar.length > 0) {
      const { grupSonMesajEkle } = await import("@/lib/kaynaklar/grupSonMesaj");
      await grupSonMesajEkle(
        kaynak.id,
        grup.mesajlar.map((m) => m.metin)
      ).catch(() => null);
    }

    const grupElenen: Record<string, number> = {};
    const eleGrup = (sebep: string, metin: string, n = 1) => {
      ele(sebep, n);
      grupElenen[sebep] = (grupElenen[sebep] ?? 0) + n;
      elemeOrnekLogla(sebep, metin);
    };

    const adaylar: {
      mesajId: number | null;
      metin: string;
      hash: string;
      gonderenUserId: string | null;
      zaman: Date | null;
    }[] = [];

    for (const m of grup.mesajlar.slice(-200)) {
      // Kartopu: ilan olmasa bile davet linki toplanır (YükleGit yöntemi)
      await whatsappDavetleriniHasatEt(
        m.metin,
        `Hasat #${kaynak.id}`
      ).catch(() => null);

      const sebep = elemeSebebi(m.metin, hedefIller);
      if (sebep) {
        eleGrup(sebep, m.metin);
        continue;
      }

      // Aday satır hash'lerini DB'den toplu sor.
      const adayHashler = rotaHashleri(m.metin).filter((h) => !turIci.has(h));
      if (adayHashler.length > 0) {
        const dbde = await prisma.satirHash.findMany({
          where: { hash: { in: adayHashler }, createdAt: { gte: new Date(Date.now() - SATIR_HASH_PENCERE_MS) } },
          select: { hash: true },
        });
        for (const h of dbde) turIci.add(h.hash);
      }

      const secim = yeniSatirlariSec(m.metin, turIci);
      rapor.satirAtlanan += secim.atlanan;

      // Tekrar paylaşılan ilan hâlâ geçerli demektir: kayıtlı ilanların "son görülme"si yenilenir
      // (yoksa ilan 2 saatte panelden düşüp 6 saatte siliniyordu, tekrarları da çöpe gidiyordu).
      if (secim.atlanan > 0) await tekrarIlanlariTazele(m.metin, m.zaman);

      if (!secim.metin) {
        eleGrup("SATIR_TEKRAR", m.metin);
        continue;
      }

      // AI öncesi: telefon+rota 48s içinde tamamen kayıtlıysa kuyruğa alma.
      const onDedup = await aiOncesiHazirla(secim.metin);
      if (onDedup.tur === "atla") {
        await sonGorulmeleriYenile(onDedup.yenilenen, m.zaman);
        eleGrup("ROTA_DEDUP", m.metin, onDedup.rotaSayisi || 1);
        continue;
      }
      if (onDedup.yenilenen.length > 0) {
        await sonGorulmeleriYenile(onDedup.yenilenen, m.zaman);
      }

      const kuyrukMetin = onDedup.metin;
      const hash = metinHashUret(kuyrukMetin);
      if (adaylar.some((a) => a.hash === hash)) {
        await tekrarIlanlariTazele(m.metin, m.zaman);
        eleGrup("TEKRAR", m.metin);
        continue;
      }

      adaylar.push({
        mesajId: m.mesajId ?? null,
        metin: guvenliKirp(kuyrukMetin, 6000),
        hash,
        gonderenUserId: m.gonderenUserId || null,
        zaman: m.zaman ?? null,
      });

      for (const h of secim.yeniHashler) {
        if (!turIci.has(h)) {
          turIci.add(h);
          yeniHashler.push(h);
        }
      }
    }

    // 48s kova + DB: aynı metinHash → kuyruğa yazma (kalıcı hash tuzağı yok)
    if (adaylar.length > 0) {
      // Satır penceresiyle aynı (6 sa): 48 saatken ertesi gün yeniden paylaşılan aynı mesaj burada takılırdı
      const hashSinir = new Date(Date.now() - Math.min(METIN_HASH_PENCERE_MS, SATIR_HASH_PENCERE_MS));
      const hashler = adaylar.map((a) => a.hash);
      const dbHash = await prisma.hamMesaj.findMany({
        where: {
          metinHash: { in: hashler },
          createdAt: { gte: hashSinir },
        },
        select: { metinHash: true },
      });
      const hashMevcut = new Set(
        dbHash.map((h) => h.metinHash).filter((x): x is string => Boolean(x))
      );
      const temiz: typeof adaylar = [];
      for (const a of adaylar) {
        if (hashMevcut.has(a.hash)) {
          await tekrarIlanlariTazele(a.metin, a.zaman);
          eleGrup("HASH_TEKRAR", a.metin);
          continue;
        }
        hashMevcut.add(a.hash);
        temiz.push(a);
      }
      adaylar.length = 0;
      adaylar.push(...temiz);
    }

    let kuyrukEklenen = 0;
    if (adaylar.length > 0) {
      const sonuc = await prisma.hamMesaj.createMany({
        data: adaylar.map((a) => ({
          kaynakId: kaynak.id,
          mesajId: a.mesajId,
          metin: a.metin,
          metinHash: a.hash,
          gonderenUserId: a.gonderenUserId,
          mesajZamani: a.zaman,
        })),
        skipDuplicates: true,
      });
      kuyrukEklenen = sonuc.count;
      rapor.kuyruga += sonuc.count;

      // unique(kaynakId, mesajId) — aynı TG mesajı yeniden gelince atlanır
      const mesajTekrar = adaylar.length - sonuc.count;
      if (mesajTekrar > 0) {
        ele("MESAJ_TEKRAR", mesajTekrar);
        console.log(
          `[kuyruk] MESAJ_TEKRAR kaynak=#${kaynak.id} atlanan=${mesajTekrar}`
        );
      }

      // skipDuplicates eski satırı atlar — userId sonradan geldiyse doldur
      for (const a of adaylar) {
        if (!a.gonderenUserId || a.mesajId == null) continue;
        await prisma.hamMesaj.updateMany({
          where: {
            kaynakId: kaynak.id,
            mesajId: a.mesajId,
            gonderenUserId: null,
          },
          data: { gonderenUserId: a.gonderenUserId },
        });
      }
    }

    // Grup bazlı teşhis: çekilen vs elenen ayrımı.
    if (grup.mesajlar.length > 0 || Object.keys(grupElenen).length > 0) {
      await grupOkumaArtir(kaynak.id, {
        cekilen: grup.mesajlar.length,
        kuyruk: kuyrukEklenen,
        elenen: grupElenen,
      });
    }

    // Entity bulunamayan / gruptan çıkılmış → PASIF (silme).
    const entityYok =
      Boolean(grup.hata) &&
      (/could not find the input entity/i.test(grup.hata || "") ||
        /PEER_ID_INVALID/i.test(grup.hata || "") ||
        /CHANNEL_PRIVATE/i.test(grup.hata || "") ||
        /gruptan ayrıl/i.test(grup.hata || ""));

    await prisma.ilanKaynagi.update({
      where: { id: kaynak.id },
      data: {
        // FB ortak akış grubu derin taramış sayılmasın: rotasyon sonTarama'ya bakıyor
        ...(secenek.sonTaramaYazma === false ? {} : { sonTarama: new Date() }),
        sonHata: grup.hata
          ? (entityYok
              ? "Takip edilmiyor — Telegram erişimi yok (gruptan çıkılmış veya entity çözülemedi)."
              : grup.hata
            ).slice(0, 300)
          : null,
        ...(entityYok ? { aktif: false, durum: "PASIF" } : {}),
        ...(typeof grup.sonMesajId === "number" &&
        grup.sonMesajId > 0 &&
        !entityYok
          ? {
              // Canlı olay + catch-up yarışı: asla geri alma
              sonMesajId: Math.max(kaynak.sonMesajId ?? 0, grup.sonMesajId),
            }
          : {}),
      },
    });
  }

  if (yeniHashler.length > 0) {
    await prisma.satirHash.createMany({
      data: yeniHashler.map((hash) => ({ hash })),
      skipDuplicates: true,
    });
    // Pencere dışına çıkıp yeniden değerlendirilen satırın saati yenilenir
    await prisma.satirHash.updateMany({ where: { hash: { in: yeniHashler } }, data: { createdAt: new Date() } });
  }

  // Günlük rapora yaz.
  const sayac: Record<string, number> = { ...rapor.elenen };
  if (rapor.satirAtlanan > 0) sayac.SATIR_ATLANAN = rapor.satirAtlanan;
  if (rapor.kuyruga > 0) sayac.KUYRUK_ALINAN = rapor.kuyruga;
  await elemeArtir(sayac);

  return rapor;
}

// --- Kuyruk çözümleme ---------------------------------------------------

/** AI→kayıt funnel — mesaj bazlı; toplam ≈ islenen. */
export type KayitFunnel = {
  aiCevapBos: number;
  rotaYok: number;
  guvenDusuk: number;
  satirEle: number;
  aracRed: number;
  tonajRed: number;
  /** AI öncesi: tüm rotalar 48s kayıtlı → AI yok. */
  rotaDedup: number;
  /** İngest (bu turda 0; eleme sayacından taşınabilir). */
  hashTekrar: number;
  mesajTekrar: number;
  maxDeneme: number;
  /** AI çağrısı başarısız (retry / tükenme). */
  aiHata: number;
  dedupAtlanan: number;
  bolgeElenen: number;
  /** Sadece çıkış koridor — kaydedilmedi. */
  cikisSay: number;
  kayitHatasi: number;
  /** En az 1 yeni ilan üreten mesaj sayısı. */
  yeniIlan: number;
  sayilmayan: number;
  sayilmayanIdler: number[];
  guvenMinKayit: number;
};

/** Funnel mesaj toplamı (guvenMinKayit hariç). */
export function kayitFunnelToplam(f: KayitFunnel): number {
  return (
    f.aiCevapBos +
    f.rotaYok +
    f.guvenDusuk +
    f.satirEle +
    f.aracRed +
    f.tonajRed +
    f.rotaDedup +
    f.hashTekrar +
    f.mesajTekrar +
    f.maxDeneme +
    f.aiHata +
    f.dedupAtlanan +
    f.bolgeElenen +
    f.cikisSay +
    f.kayitHatasi +
    f.yeniIlan +
    f.sayilmayan
  );
}

export type KuyrukRaporu = {
  islenen: number;
  yeniIlan: number;
  /** Kaydet: aynı rota 48s içinde yenilendi, yeni satır yok. */
  dedupAtlanan: number;
  bildirilen: number;
  kalan: number;
  hata: string | null;
  /** Gece penceresinde AI ertelendi. */
  geceErtelendi?: boolean;
  bolgeElenen?: number;
  cagriSayisi?: number;
  /** Bu turda seçilen ham mesaj id'leri (test tekrarı için). */
  mesajIdler?: number[];
  /** AI sonrası kayıp kırılımı. */
  funnel?: KayitFunnel;
};

type PartiMesaj = { id: number; metin: string };

/**
 * Kayıt öncesi: araç tipi + iki uç da hatta (TAM).
 * Araç belirsiz (kod/metin yok) → geçir; sadece açık uyumsuz elenir.
 * DISI burada false — üst katmanda sayılır.
 */
function koridorVeYakaUygunMu(
  ilan: CozulmusIlan,
  koridorSet: Set<string>,
  hamMetin?: string,
  seferCikisIller: readonly string[] = []
): boolean {
  if (!ilan.cikisIl) return false;
  const tip =
    ilan.koridorTipi ||
    koridorTipiBelirle(koridorSet, ilan.cikisIl, ilan.varisIl, seferCikisIller);
  ilan.koridorTipi = tip;
  // Yalnız TAM (iki uç da koridorda) ve gerçek varışsız CIKIS (varisIl === null) kayda alınır.
  const koridorGecerli =
    tip === "TAM" ||
    (tip === "CIKIS" && !ilan.varisIl);
  if (!koridorGecerli) return false;

  return yakaKaydaUygunMu(
    {
      cikisIl: ilan.cikisIl,
      varisIl: ilan.varisIl,
      nereden: ilan.nereden,
      nereye: ilan.nereye,
      hamMetin,
    },
    koridorSet
  );
}

function ilanKaydaUygunMu(
  ilan: CozulmusIlan,
  tercih: AiTercihleri,
  koridorSet: Set<string>,
  hamMetin?: string
): boolean {
  if (!koridorVeYakaUygunMu(ilan, koridorSet, hamMetin, tercih.seferCikisIller)) return false;
  if (!araciUyuyorMu(ilan, tercih, hamMetin)) return false;
  return true;
}

/**
 * Tek mesaj — en son çare. Parti ikiye bölüne bölüne buraya iner.
 */
async function tekMesajCozumle(
  mesaj: PartiMesaj,
  kapsam: string[],
  filtre: CozumFiltre
): Promise<{
  sonuc: MesajIlani[];
  basarili: number[];
  basarisiz: number[];
  cagri: number;
  bolgeElenen: number;
  bolgeKirilim: BolgeEleKirilim;
  ele: CozumEleSayac;
}> {
  try {
    const rapor = await mesajlariCozumle(
      [{ anahtar: mesaj.id, metin: mesaj.metin }],
      kapsam,
      filtre
    );
    return {
      sonuc: rapor.ilanlar,
      basarili: [mesaj.id],
      basarisiz: [],
      cagri: 1,
      bolgeElenen: rapor.bolgeElenen,
      bolgeKirilim: rapor.bolgeKirilim,
      ele: rapor.ele,
    };
  } catch (hata) {
    const { aiSertDurdurma } = await import("@/lib/ai/istemci");
    if (aiSertDurdurma(hata)) throw hata;

    const metin = hata instanceof Error ? hata.message : "Çözümlenemedi";
    await prisma.hamMesaj.update({
      where: { id: mesaj.id },
      data: { hata: metin.slice(0, 300) },
    });
    return {
      sonuc: [],
      basarili: [],
      basarisiz: [mesaj.id],
      cagri: 1,
      bolgeElenen: 0,
      bolgeKirilim: { ...BOS_BOLGE_KIRILIM },
      ele: bosCozumEle(),
    };
  }
}

/**
 * Parti başarısız olunca ikiye böl. Tek tek deneme en son çare:
 * 8 mesajlık parti → 4+4 → 2+2 → 1+1. Böylece iyi mesajlar pahalı
 * tekil çağrıya düşmeden kurtulur.
 */
async function bolerekCozumle(
  parti: PartiMesaj[],
  kapsam: string[],
  bitis: number,
  filtre: CozumFiltre
): Promise<{
  sonuc: MesajIlani[];
  basarili: number[];
  basarisiz: number[];
  bolgeElenen: number;
  bolgeKirilim: BolgeEleKirilim;
  cagri: number;
  ele: CozumEleSayac;
}> {
  if (parti.length === 0) {
    return {
      sonuc: [],
      basarili: [],
      basarisiz: [],
      bolgeElenen: 0,
      bolgeKirilim: { ...BOS_BOLGE_KIRILIM },
      cagri: 0,
      ele: bosCozumEle(),
    };
  }
  if (Date.now() > bitis) {
    return {
      sonuc: [],
      basarili: [],
      basarisiz: [],
      bolgeElenen: 0,
      bolgeKirilim: { ...BOS_BOLGE_KIRILIM },
      cagri: 0,
      ele: bosCozumEle(),
    };
  }

  if (parti.length === 1) {
    return tekMesajCozumle(parti[0]!, kapsam, filtre);
  }

  try {
    const rapor = await mesajlariCozumle(
      parti.map((m) => ({ anahtar: m.id, metin: m.metin })),
      kapsam,
      filtre
    );
    return {
      sonuc: rapor.ilanlar,
      basarili: parti.map((m) => m.id),
      basarisiz: [],
      bolgeElenen: rapor.bolgeElenen,
      bolgeKirilim: rapor.bolgeKirilim,
      cagri: 1,
      ele: rapor.ele,
    };
  } catch (hata) {
    const { aiSertDurdurma } = await import("@/lib/ai/istemci");
    // Tavan / günlük bütçe: yarıya bölüp yeniden deneme = daha çok çağrı.
    if (aiSertDurdurma(hata)) throw hata;

    const orta = Math.ceil(parti.length / 2);
    const sol = await bolerekCozumle(
      parti.slice(0, orta),
      kapsam,
      bitis,
      filtre
    );
    const sag = await bolerekCozumle(
      parti.slice(orta),
      kapsam,
      bitis,
      filtre
    );
    return {
      sonuc: [...sol.sonuc, ...sag.sonuc],
      basarili: [...sol.basarili, ...sag.basarili],
      basarisiz: [...sol.basarisiz, ...sag.basarisiz],
      bolgeElenen: sol.bolgeElenen + sag.bolgeElenen,
      bolgeKirilim: bolgeKirilimTopla(sol.bolgeKirilim, sag.bolgeKirilim),
      cagri: sol.cagri + sag.cagri,
      ele: cozumEleTopla(sol.ele, sag.ele),
    };
  }
}

/**
 * Kuyruktan işlenecek mesajları seçer.
 *
 * Düz FIFO'da tek bir yoğun grup partinin tamamını doldurup diğer
 * grupları aç bırakıyordu: panelde "6 grupta 0 ilan" görünmesinin
 * sebeplerinden biri buydu. Sıra gruplar arasında dönüşümlü dağıtılır.
 */
async function partiSec(limit: number): Promise<
  {
    id: number;
    metin: string;
    kaynakId: number | null;
    denemeSayisi: number;
    gonderenUserId: string | null;
    mesajId: number | null;
    mesajZamani: Date | null;
  }[]
> {
  const havuz = await prisma.hamMesaj.findMany({
    // denemeSayisi >= AI_MAX_DENEME → daha deneme yok. LIFO (createdAt: "desc"): en taze ilan önce çözülür!
    where: { islendi: false, denemeSayisi: { lt: AI_MAX_DENEME } },
    orderBy: { createdAt: "desc" },
    take: limit * 5,
    select: {
      id: true,
      metin: true,
      kaynakId: true,
      denemeSayisi: true,
      gonderenUserId: true,
      mesajId: true,
      mesajZamani: true,
    },
  });
  if (havuz.length <= limit) return havuz;

  const kuyruklar = new Map<number | null, typeof havuz>();
  for (const mesaj of havuz) {
    const liste = kuyruklar.get(mesaj.kaynakId) ?? [];
    liste.push(mesaj);
    kuyruklar.set(mesaj.kaynakId, liste);
  }

  const secilen: typeof havuz = [];
  let sira = 0;
  while (secilen.length < limit) {
    let eklendi = false;
    for (const liste of kuyruklar.values()) {
      if (sira >= liste.length) continue;
      secilen.push(liste[sira]);
      eklendi = true;
      if (secilen.length === limit) break;
    }
    if (!eklendi) break;
    sira += 1;
  }
  return secilen;
}

export type KuyrukSecenek = {
  /**
   * Test modu: AI_KAPALI ve gece ertelemeyi yok sayar, tek tur 10 mesaj.
   * Cron'lar hâlâ kill switch'e bağlı kalır.
   */
  testModu?: boolean;
  /** Verilirse partiSec atlanır — aynı 10 mesajı yeniden ölçmek için. */
  mesajIdler?: number[];
  /** Verilirse bu model kullanılır (ikinci şans ajanı: güçlü model). */
  model?: string;
};

/**
 * Kuyruktaki ham mesajları AI ile çözümler.
 *
 * Gece (23:00–06:00 TR) AI çalışmaz: mesajlar HamMesaj'da birikir.
 * Sabah aynı kelimeler 8 kez atılmışsa satır hash sayesinde tek seferde
 * elenir — gece erteleme bu yüzden ekstra tasarruf sağlar.
 * Telegram okuması gece de devam eder (bedava).
 */
export async function kuyrugunuCoz(
  limit = 10,
  secenek: KuyrukSecenek = {}
): Promise<KuyrukRaporu> {
  const rapor: KuyrukRaporu = {
    islenen: 0,
    yeniIlan: 0,
    dedupAtlanan: 0,
    bildirilen: 0,
    kalan: 0,
    hata: null,
    bolgeElenen: 0,
    cagriSayisi: 0,
    mesajIdler: [],
  };
  const testModu = Boolean(secenek.testModu);

  if (!testModu && aiKapaliMi()) {
    rapor.hata = "AI_KAPALI=true — kuyruk işlenmiyor.";
    rapor.kalan = await prisma.hamMesaj.count({ where: { islendi: false } });
    return rapor;
  }

  if (!testModu && aiGeceMi()) {
    rapor.geceErtelendi = true;
    rapor.kalan = await prisma.hamMesaj.count({ where: { islendi: false } });
    await elemeArtir({ GECE_ERTELEME: 1 });
    return rapor;
  }

  if (!(await butceMusaitMi())) {
    rapor.hata = "Günlük AI bütçesi doldu — otomatik kesildi.";
    rapor.kalan = await prisma.hamMesaj.count({ where: { islendi: false } });
    return rapor;
  }

  // Kill switch test modunda bypass; yine de Claude veya OpenAI anahtarı şart.
  if (!testModu && !aiKullanilabilir()) {
    rapor.hata = "ANTHROPIC_API_KEY / OPENAI_API_KEY tanımlı değil veya AI kapalı.";
    return rapor;
  }

  // Taze olmayan paylaşım: iş büyük ihtimalle verildi; AI'ye gitmez.
  // Gece koruma penceresi (yeniIlanSinir: sabah 07:00-10:00 arası gece 23:00'ten başlayan yükleri korur)
  // ve AI kesintisinde bekleyenler muaf tutulur.
  const eskiSinir = yeniIlanSinir();
  const muafBas = await kesintiMuafBaslangici();
  const eskiAtilan = await prisma.hamMesaj.updateMany({
    where: {
      islendi: false,
      OR: [
        { mesajZamani: { lt: eskiSinir } },
        { mesajZamani: null, createdAt: { lt: eskiSinir } },
      ],
      ...(muafBas ? { createdAt: { lt: muafBas } } : {}),
    },
    data: { islendi: true, hata: "4 saatten eski paylaşım — işlenmedi" },
  });
  if (eskiAtilan.count > 0) console.log(`[kuyruk] eski mesaj atıldı: ${eskiAtilan.count}`);

  const hedefLimit = Math.max(1, Math.min(limit, 80));
  const secilen =
    secenek.mesajIdler && secenek.mesajIdler.length > 0
      ? await prisma.hamMesaj.findMany({
          where: {
            id: { in: secenek.mesajIdler },
            islendi: false,
            denemeSayisi: { lt: AI_MAX_DENEME },
          },
          select: {
            id: true,
            metin: true,
            kaynakId: true,
            denemeSayisi: true,
            gonderenUserId: true,
            mesajId: true,
            mesajZamani: true,
          },
        })
      : await partiSec(hedefLimit);
  if (secilen.length === 0) return rapor;
  rapor.mesajIdler = secilen.map((m) => m.id);

  // Her denemede artır; 2'yi geçince kalıcı HATA, AI'ya gönderme.
  const parti: typeof secilen = [];
  const maxDenemeIdler: number[] = [];
  for (const m of secilen) {
    const guncel = await prisma.hamMesaj.update({
      where: { id: m.id },
      data: { denemeSayisi: { increment: 1 } },
      select: { id: true, denemeSayisi: true },
    });
    if (guncel.denemeSayisi > AI_MAX_DENEME) {
      await prisma.hamMesaj.update({
        where: { id: m.id },
        data: {
          islendi: true,
          hata: `Max deneme (${AI_MAX_DENEME}) aşıldı — kalıcı HATA.`,
        },
      });
      maxDenemeIdler.push(m.id);
      continue;
    }
    parti.push(m);
  }
  if (maxDenemeIdler.length > 0) {
    rapor.islenen += maxDenemeIdler.length;
  }
  if (parti.length === 0) {
    rapor.funnel = {
      aiCevapBos: 0,
      rotaYok: 0,
      guvenDusuk: 0,
      satirEle: 0,
      aracRed: 0,
      tonajRed: 0,
      rotaDedup: 0,
      hashTekrar: 0,
      mesajTekrar: 0,
      maxDeneme: maxDenemeIdler.length,
      aiHata: 0,
      dedupAtlanan: 0,
      bolgeElenen: 0,
      cikisSay: 0,
      kayitHatasi: 0,
      yeniIlan: 0,
      sayilmayan: 0,
      sayilmayanIdler: [],
      guvenMinKayit: GUVEN_MIN_KAYIT,
    };
    rapor.kalan = await prisma.hamMesaj.count({ where: { islendi: false } });
    return rapor;
  }

  // AI öncesi rota dedup — spam listeler OpenAI'ye gitmesin.
  const aiParti: {
    id: number;
    metin: string;
    kaynakId: number | null;
    gonderenUserId: string | null;
    mesajId: number | null;
  }[] = [];
  let onDedupAtlanan = 0;
  for (const m of parti) {
    const on = await aiOncesiHazirla(m.metin);
    if (on.yenilenen.length > 0) {
      await sonGorulmeleriYenile(on.yenilenen, m.mesajZamani);
    }
    if (on.tur === "atla") {
      await prisma.hamMesaj.update({
        where: { id: m.id },
        data: {
          islendi: true,
          hata: `ROTA_DEDUP: ${on.rotaSayisi} rota 48s içinde kayıtlı — AI atlandı`,
          denemeSayisi: { decrement: 1 }, // AI denemedi — sayacı geri al
        },
      });
      onDedupAtlanan += 1;
      console.log(
        `[kuyruk] rotaDedup ham=#${m.id} rota=${on.rotaSayisi} ` +
          JSON.stringify(m.metin.slice(0, 80).replace(/\s+/g, " "))
      );
      continue;
    }
    aiParti.push({
      id: m.id,
      metin: on.metin,
      kaynakId: m.kaynakId,
      gonderenUserId:
        "gonderenUserId" in m ? (m.gonderenUserId as string | null) : null,
      mesajId: "mesajId" in m ? (m.mesajId as number | null) : null,
    });
  }
  if (onDedupAtlanan > 0) {
    await elemeArtir({ ROTA_DEDUP: onDedupAtlanan });
    rapor.islenen += onDedupAtlanan;
  }

  // Jev ön elemesi — ilan olmadığı neredeyse kesin mesajlar OpenAI'ye gitmesin.
  // Skor alınamazsa (hata/zaman aşımı) mesaj elenmez.
  if (aiParti.length > 0 && jevKullanilabilir()) {
    const esik = jevEsik();
    const skorlar = await Promise.all(aiParti.map((m) => jevYukIlaniSkoru(m.metin)));
    const kalanlar: typeof aiParti = [];
    let jevElenen = 0;
    for (let i = 0; i < aiParti.length; i++) {
      const m = aiParti[i]!;
      const skor = skorlar[i];
      // Açıkça yük olan mesaj (telefon + iki il + tır/ton/13.60…) ücretsiz ön süzgeçle elenmez:
      // 23.11'de "Ankara İstanbul Arnavutköy 1360 açık kapalı farketmez paletli alçı" 0.12 skorla elenmişti.
      const kesinYuk =
        telefonVarMi(m.metin) &&
        gucluYukMu(sadelestir(m.metin));
      if (skor === null || skor === undefined || skor >= esik || kesinYuk) {
        kalanlar.push(m);
        continue;
      }
      await prisma.hamMesaj.update({
        where: { id: m.id },
        data: {
          islendi: true,
          hata: `JEV_ELE: ilan skoru ${skor.toFixed(2)} < ${esik} — AI atlandı`,
          denemeSayisi: { decrement: 1 },
        },
      });
      jevElenen += 1;
    }
    if (jevElenen > 0) {
      await elemeArtir({ JEV_ELE: jevElenen });
      rapor.islenen += jevElenen;
      console.log(`[kuyruk] jev elendi=${jevElenen}/${aiParti.length} esik=${esik}`);
    }
    aiParti.splice(0, aiParti.length, ...kalanlar);
  }

  if (aiParti.length === 0) {
    rapor.funnel = {
      aiCevapBos: 0,
      rotaYok: 0,
      guvenDusuk: 0,
      satirEle: 0,
      aracRed: 0,
      tonajRed: 0,
      rotaDedup: onDedupAtlanan,
      hashTekrar: 0,
      mesajTekrar: 0,
      maxDeneme: maxDenemeIdler.length,
      aiHata: 0,
      dedupAtlanan: 0,
      bolgeElenen: 0,
      cikisSay: 0,
      kayitHatasi: 0,
      yeniIlan: 0,
      sayilmayan: 0,
      sayilmayanIdler: [],
      guvenMinKayit: GUVEN_MIN_KAYIT,
    };
    console.log(`[kuyruk] funnel ${JSON.stringify(rapor.funnel)}`);
    rapor.kalan = await prisma.hamMesaj.count({ where: { islendi: false } });
    return rapor;
  }

  const tercih = await aiTercihleriOku();
  const kapsam = koridorIlKumesi(tercih.koridorIller);
  const anaUs = tercih.anaUs || ilBul(tercih.sehir);
  // Prompt ve sunucu filtresi AYNI koridor listesi (iki uç zorunlu).
  const filtre: CozumFiltre = { filtreIlleri: kapsam, seferCikisIller: tercih.seferCikisIller, anaUs, ...(secenek.model ? { model: secenek.model } : {}) };
  const bitis = Date.now() + COZUM_BUTCE_MS;

  const cozum = await bolerekCozumle(
    aiParti.map((m) => ({ id: m.id, metin: m.metin })),
    kapsam,
    bitis,
    filtre
  );

  const cozulenler = cozum.sonuc;
  rapor.islenen += cozum.basarili.length + cozum.basarisiz.length;
  rapor.bolgeElenen = cozum.bolgeElenen;
  rapor.cagriSayisi = cozum.cagri;

  if (cozum.bolgeElenen > 0) {
    await elemeArtir({
      BOLGE_ROTA: cozum.bolgeElenen,
      BOLGE_ROTA_CIKIS_DISI: cozum.bolgeKirilim.cikisDisi,
      BOLGE_ROTA_VARIS_DISI: cozum.bolgeKirilim.varisDisi,
      BOLGE_ROTA_IKISI_DISI: cozum.bolgeKirilim.ikisiDisi,
    });
  }
  if (cozum.cagri > 0) {
    await elemeArtir({ AI_CAGRI: cozum.cagri });
  }
  if (cozum.ele.aiCevapBos > 0) {
    await elemeArtir({ AI_CEVAP_BOS: cozum.ele.aiCevapBos });
  }
  if (cozum.ele.rotaYok > 0) {
    await elemeArtir({ AI_ROTA_YOK: cozum.ele.rotaYok });
  }
  if (cozum.ele.guvenDusuk > 0) {
    await elemeArtir({ AI_GUVEN_DUSUK: cozum.ele.guvenDusuk });
  }
  if (cozum.ele.satirEle > 0) {
    await elemeArtir({ AI_SATIR_ELE: cozum.ele.satirEle });
  }
  if (cozum.ele.cikisSay > 0) {
    await elemeArtir({ KORIDOR_CIKIS_SAY: cozum.ele.cikisSay });
  }

  const metinler = new Map(aiParti.map((m) => [m.id, m.metin]));
  const kaynaklar = new Map(aiParti.map((m) => [m.id, m.kaynakId]));
  const gonderenler = new Map(aiParti.map((m) => [m.id, m.gonderenUserId]));
  const kaynakMesajlar = new Map(aiParti.map((m) => [m.id, m.mesajId]));
  // Orijinal ham metin kaydı için (kısmi metin yerine tam)
  const hamTam = new Map(parti.map((m) => [m.id, m.metin]));

  // Aynı kaynağa ait ilanlar birlikte kaydedilir.
  const kaynagaGore = new Map<
    number | null,
    {
      ilan: CozulmusIlan;
      hamMetin: string;
      gonderenUserId?: string | null;
      kaynakMesajId?: number | null;
      hamMesajId?: number | null;
    }[]
  >();

  const koridorSet = new Set(kapsam);
  let aracElenen = 0;
  let uzakElenen = 0;
  let tonajElenen = 0;
  let parcaElenen = 0;
  // Parça yük şimdilik alınmaz; Ayar "ai_parca_yuk_getir" = "1" ise alınır
  const parcaGetir =
    (await prisma.ayar.findUnique({ where: { anahtar: PARCA_YUK_ANAHTAR } }))?.deger === "1";
  let kayitRotaYok = 0;
  let kayitHatasi = 0;
  const kaydaAdayMesaj = new Set<number>();
  const tonajMesaj = new Set<number>();
  const aracMesaj = new Set<number>();
  const parcaMesaj = new Set<number>();
  const bolgeMesaj = new Set<number>();
  const cikisMesaj = new Set<number>();
  // Ayardaki azami tonaj (28) — maliyet tonajı (26) değil; 27 tonluk tır yükü elenmesin
  const istiap = Math.max(tercih.maxTonaj ?? 0, tercih.maliyet.tonaj);
  for (const { anahtar, ilan } of cozulenler) {
    const hamMetin = hamTam.get(anahtar) ?? metinler.get(anahtar) ?? "";
    // ÖNCE KORİDOR + YAKA KONTROLÜ: Sivas/Çanakkale/Malatya/Samsun vb. koridor dışı ilanlar
    // tonaj/parça/araç reddiyle bile ELENDI olarak veritabanına ASLA yazılmaz!
    if (!koridorVeYakaUygunMu(ilan, koridorSet, hamMetin, tercih.seferCikisIller)) {
      const tip = koridorTipiBelirle(koridorSet, ilan.cikisIl, ilan.varisIl);
      if (tip === "CIKIS" && ilan.varisIl) {
        cikisMesaj.add(anahtar);
        console.log(
          `[kuyruk] cikisSay ham=#${anahtar} g=${ilan.guvenSkoru} ${ilan.cikisIl}→${ilan.varisIl}`
        );
      } else {
        uzakElenen += 1;
        bolgeMesaj.add(anahtar);
        console.log(
          `[kuyruk] bolgeRed ham=#${anahtar} g=${ilan.guvenSkoru} ${ilan.cikisIl || "?"}→${ilan.varisIl || "?"}`
        );
      }
      continue;
    }
    // Tonaj aşımı → kaydet ELENDI (Şüpheli'de görünsün)
    if (
      ilan.tonaj != null &&
      ilan.tonaj > istiap &&
      ilan.cikisIl
    ) {
      const kaynakId = kaynaklar.get(anahtar) ?? null;
      await ilanlariKaydet(
        kaynakId,
        [
          {
            ilan: { ...ilan, guvenSkoru: Math.min(ilan.guvenSkoru, 40) },
            hamMetin: `[tonaj aşımı] ${hamMetin}`,
            gonderenUserId: gonderenler.get(anahtar) ?? null,
            kaynakMesajId: kaynakMesajlar.get(anahtar) ?? null,
            hamMesajId: anahtar,
          },
        ],
        { durum: "ELENDI" }
      );
      tonajElenen += 1;
      tonajMesaj.add(anahtar);
      continue;
    }
    // Küçük kamyonet / Isuzu / 6-8-10 (on) teker / kırkayak ve parça palet yükleri veritabanına HİÇ çekilmez!
    const ilgiliSatir =
      (ilan.nereden && ilan.nereye ? rotaSatiriniBul(ilan.nereden, ilan.nereye, hamMetin) : null) ||
      (hamMetin.length < 400 && rotaSatirSayisi(hamMetin) <= 1 ? hamMetin : null);
    if (kucukAracYukuMu(ilan, ilgiliSatir)) {
      aracElenen += 1;
      aracMesaj.add(anahtar);
      console.log(`[kuyruk] kucukAracRed (kaydedilmedi) ham=#${anahtar} ${ilan.cikisIl}→${ilan.varisIl || "?"} tip=${ilan.aracTipi || "-"}`);
      continue;
    }
    if (!parcaGetir && ilan.cikisIl && parcaYukMu(ilan, hamMetin)) {
      parcaElenen += 1;
      parcaMesaj.add(anahtar);
      console.log(`[kuyruk] parcaYukRed (kaydedilmedi) ham=#${anahtar} ${ilan.cikisIl}→${ilan.varisIl || "?"}`);
      continue;
    }
    if (!ilanKaydaUygunMu(ilan, tercih, koridorSet, hamMetin)) {
      const tonajAsimi = Boolean(tercih.maxTonaj && ilan.tonaj && ilan.tonaj > tercih.maxTonaj);
      if (tonajAsimi) {
        const kaynakId = kaynaklar.get(anahtar) ?? null;
        await ilanlariKaydet(
          kaynakId,
          [
            {
              ilan,
              hamMetin: `[tonaj aşımı] ${hamMetin}`,
              gonderenUserId: gonderenler.get(anahtar) ?? null,
              kaynakMesajId: kaynakMesajlar.get(anahtar) ?? null,
              hamMesajId: anahtar,
            },
          ],
          { durum: "ELENDI" }
        );
        tonajElenen += 1;
        tonajMesaj.add(anahtar);
        console.log(`[kuyruk] tonajRed→ELENDI ham=#${anahtar} tonaj=${ilan.tonaj} max=${tercih.maxTonaj}`);
      } else if (!araciUyuyorMu(ilan, tercih, hamMetin)) {
        // Araç reddi → yine kaydet (ELENDI): yöneticide Şüpheli'de görünür; başka araçlı
        // üyelere (damper, frigo…) normal ilan olarak gider. Güven puanı korunur, yoksa
        // üye listesi / bildirimi eşiğinin altında kalıyordu.
        const kaynakId = kaynaklar.get(anahtar) ?? null;
        const elenen = ilan;
        await ilanlariKaydet(
          kaynakId,
          [
            {
              ilan: elenen,
              hamMetin: `[araç tipi] ${hamMetin}`,
              gonderenUserId: gonderenler.get(anahtar) ?? null,
              kaynakMesajId: kaynakMesajlar.get(anahtar) ?? null,
              hamMesajId: anahtar,
            },
          ],
          { durum: "ELENDI" }
        );
        aracElenen += 1;
        aracMesaj.add(anahtar);
        console.log(
          `[kuyruk] aracRed→ELENDI ham=#${anahtar} g=${elenen.guvenSkoru} ` +
            `${ilan.cikisIl}→${ilan.varisIl || "?"} tip=${ilan.aracTipiKod || ilan.aracTipi || "?"}`
        );
      } else {
        const tip = koridorTipiBelirle(
          koridorSet,
          ilan.cikisIl,
          ilan.varisIl
        );
        if (tip === "CIKIS" && ilan.varisIl) {
          cikisMesaj.add(anahtar);
          console.log(
            `[kuyruk] cikisSay ham=#${anahtar} g=${ilan.guvenSkoru} ` +
              `${ilan.cikisIl}→${ilan.varisIl}`
          );
        } else {
          uzakElenen += 1;
          bolgeMesaj.add(anahtar);
          console.log(
            `[kuyruk] bolgeRed ham=#${anahtar} g=${ilan.guvenSkoru} ` +
              `${ilan.cikisIl}→${ilan.varisIl || "?"} tip=${tip}`
          );
        }
      }
      continue;
    }
    const kaynakId = kaynaklar.get(anahtar) ?? null;
    const uid = gonderenler.get(anahtar) ?? null;
    const tgMsg = kaynakMesajlar.get(anahtar) ?? null;
    if (!uid) {
      console.warn(
        `[kuyruk] uid YOK hamMesaj=#${anahtar} tgMsg=${tgMsg ?? "-"} ` +
          `${ilan.cikisIl || "?"}→${ilan.varisIl || "?"}`
      );
    }
    const liste = kaynagaGore.get(kaynakId) ?? [];
    liste.push({
      ilan,
      hamMetin,
      gonderenUserId: uid,
      kaynakMesajId: tgMsg,
      hamMesajId: anahtar, // HamMesaj.id — kalıcı bağ
    });
    kaynagaGore.set(kaynakId, liste);
    kaydaAdayMesaj.add(anahtar);
  }
  if (aracElenen > 0) await elemeArtir({ ARAC_TIP: aracElenen });
  if (uzakElenen > 0) await elemeArtir({ BOLGE_ROTA: uzakElenen });
  if (tonajElenen > 0) await elemeArtir({ TONAJ_ASIMI: tonajElenen });
  if (parcaElenen > 0) await elemeArtir({ PARCA_YUK: parcaElenen });

  const yeniler: KaydedilenIlan[] = [];
  const kaliteMesaj = new Map<number, string>();
  let kaliteElenen = 0;
  for (const [kaynakId, bulunanlar] of kaynagaGore) {
    const kayit = await ilanlariKaydet(kaynakId, bulunanlar);
    yeniler.push(...kayit.yeniler);
    rapor.dedupAtlanan += kayit.dedupAtlanan;
    kaliteElenen += kayit.kaliteRed;
    for (const [hid, sebep] of kayit.kaliteRedSebepleri) if (!kaliteMesaj.has(hid)) kaliteMesaj.set(hid, sebep);
    kayitRotaYok += kayit.rotaYok;
    kayitHatasi += kayit.kayitHatasi;

    if (kaynakId && kayit.yeniler.length > 0) {
      await prisma.ilanKaynagi.update({
        where: { id: kaynakId },
        data: { bulunanAdet: { increment: kayit.yeniler.length } },
      });
    }
  }

  if (kaliteElenen > 0) await elemeArtir({ KALITE_RED: kaliteElenen });

  // Başarılı AI çağrısı — iz: yeni ilan yoksa hata alanına sebep yaz.
  const yeniMesaj = new Set(
    yeniler.map((y) => y.hamMesajId).filter((x): x is number => x != null)
  );
  // Mesaj bazlı funnel ataması (her id tam 1 kova)
  const kova = {
    aiCevapBos: 0,
    rotaYok: 0,
    guvenDusuk: 0,
    satirEle: 0,
    aracRed: 0,
    tonajRed: 0,
    dedupAtlanan: 0,
    bolgeElenen: 0,
    cikisSay: 0,
    kayitHatasi: 0,
    yeniIlan: 0,
    aiHata: 0,
    sayilmayan: 0,
  };
  const sayilmayanIdler: number[] = [];
  const atanmis = new Set<number>();

  const ata = (id: number, tur: keyof typeof kova) => {
    if (atanmis.has(id)) return;
    atanmis.add(id);
    kova[tur] += 1;
  };

  for (const id of maxDenemeIdler) atanmis.add(id);

  // rotaDedup: aiParti dışında kalan parti üyeleri
  const aiIdSet = new Set(aiParti.map((m) => m.id));
  for (const m of parti) {
    if (!aiIdSet.has(m.id)) atanmis.add(m.id);
  }

  for (const id of cozum.basarisiz) {
    ata(id, "aiHata");
  }

  for (const id of cozum.basarili) {
    let hata: string | null = null;
    if (yeniMesaj.has(id)) {
      hata = null;
      ata(id, "yeniIlan");
    } else if (kaliteMesaj.has(id)) {
      hata = `Kalite kapısı: ${kaliteMesaj.get(id)} → ELENDI kaydı (Şüpheli)`;
      ata(id, "aracRed");
    } else if (kaydaAdayMesaj.has(id)) {
      hata = "Kayıt adayıydı — dedup/yenileme (yeni satır yok)";
      ata(id, "dedupAtlanan");
    } else if (tonajMesaj.has(id)) {
      hata = "Tonaj aşımı → ELENDI kaydı";
      ata(id, "tonajRed");
    } else if (parcaMesaj.has(id)) {
      hata = "Parça yük → ELENDI kaydı";
      ata(id, "aracRed");
    } else if (aracMesaj.has(id)) {
      hata = "Araç tipi → ELENDI kaydı (Şüpheli)";
      ata(id, "aracRed");
    } else if (cikisMesaj.has(id)) {
      hata = "Koridor CIKIS — sadece sayıldı, kaydedilmedi";
      ata(id, "cikisSay");
    } else if (bolgeMesaj.has(id)) {
      hata = "Koridor/uzak varış reddi";
      ata(id, "bolgeElenen");
    } else if (cozulenler.some((c) => c.anahtar === id)) {
      hata = "İlan üretildi ama kayıt öncesi elendi";
      ata(id, "bolgeElenen");
    } else if (cozum.ele.aiCevapBos > 0 && kova.aiCevapBos < cozum.ele.aiCevapBos) {
      hata = "AI boş ilan listesi (koridor dışı / ilan değil)";
      ata(id, "aiCevapBos");
    } else if (cozum.ele.guvenDusuk > 0 && kova.guvenDusuk < cozum.ele.guvenDusuk) {
      hata = `AI güven < ${GUVEN_MIN_KAYIT}`;
      ata(id, "guvenDusuk");
    } else if (cozum.ele.satirEle > 0 && kova.satirEle < cozum.ele.satirEle) {
      hata = "AI satır elemesi";
      ata(id, "satirEle");
    } else if (cozum.ele.cikisSay > 0 && kova.cikisSay < cozum.ele.cikisSay) {
      hata = "Koridor CIKIS — sadece sayıldı";
      ata(id, "cikisSay");
    } else if (
      cozum.ele.rotaYok + kayitRotaYok > 0 ||
      cozum.ele.bolgeElenen > 0
    ) {
      hata = "AI rota yok / bölge elemesi";
      ata(id, "rotaYok");
    } else {
      hata = `AI ilan yok (rota/güven<${GUVEN_MIN_KAYIT}/satır elemesi)`;
      ata(id, "rotaYok");
    }
    const metin = (hamTam.get(id) ?? metinler.get(id) ?? "").slice(0, 80);
    if (hata) {
      console.log(
        `[kuyruk] ham=#${id} hata=${hata} metin=${JSON.stringify(metin)}`
      );
    }
    await prisma.hamMesaj.update({
      where: { id },
      data: { islendi: true, hata },
    });
  }

  // Max denemeye ulaşmış başarısızlar: kalıcı HATA, bir daha kuyruk yok.
  if (cozum.basarisiz.length > 0) {
    const tukenen = await prisma.hamMesaj.findMany({
      where: {
        id: { in: cozum.basarisiz },
        denemeSayisi: { gte: AI_MAX_DENEME },
      },
      select: { id: true },
    });
    if (tukenen.length > 0) {
      await prisma.hamMesaj.updateMany({
        where: { id: { in: tukenen.map((t) => t.id) } },
        data: {
          islendi: true,
          hata: `Max deneme (${AI_MAX_DENEME}) aşıldı — kalıcı HATA.`,
        },
      });
    }
  }

  // islenen kapsayan tüm id'ler — atanmayanlar sayilmayan
  const islenenIdler = [
    ...maxDenemeIdler,
    ...parti.filter((m) => !aiIdSet.has(m.id)).map((m) => m.id),
    ...cozum.basarili,
    ...cozum.basarisiz,
  ];
  for (const id of islenenIdler) {
    if (!atanmis.has(id)) {
      kova.sayilmayan += 1;
      sayilmayanIdler.push(id);
      atanmis.add(id);
    }
  }

  const funnel: KayitFunnel = {
    aiCevapBos: kova.aiCevapBos,
    rotaYok: kova.rotaYok,
    guvenDusuk: kova.guvenDusuk,
    satirEle: kova.satirEle,
    aracRed: kova.aracRed,
    tonajRed: kova.tonajRed,
    rotaDedup: onDedupAtlanan,
    hashTekrar: 0,
    mesajTekrar: 0,
    maxDeneme: maxDenemeIdler.length,
    aiHata: kova.aiHata,
    dedupAtlanan: kova.dedupAtlanan,
    bolgeElenen: kova.bolgeElenen,
    cikisSay: kova.cikisSay,
    kayitHatasi: kova.kayitHatasi,
    yeniIlan: kova.yeniIlan,
    sayilmayan: kova.sayilmayan,
    sayilmayanIdler,
    guvenMinKayit: GUVEN_MIN_KAYIT,
  };

  let toplam = kayitFunnelToplam(funnel);
  if (toplam !== rapor.islenen) {
    const fark = rapor.islenen - toplam;
    if (fark > 0) {
      funnel.sayilmayan += fark;
      console.warn(
        `[kuyruk] FUNNEL_DENGE islenen=${rapor.islenen} toplam=${toplam} ` +
          `sayilmayan+=${fark} idler=${JSON.stringify(sayilmayanIdler)} ` +
          `mesajIdler=${JSON.stringify(rapor.mesajIdler)}`
      );
    } else {
      console.warn(
        `[kuyruk] FUNNEL_DENGE fazla islenen=${rapor.islenen} toplam=${toplam} ` +
          `funnel=${JSON.stringify(funnel)}`
      );
    }
    toplam = kayitFunnelToplam(funnel);
  }
  if (sayilmayanIdler.length > 0) {
    console.warn(
      `[kuyruk] sayilmayan idler=${JSON.stringify(sayilmayanIdler)}`
    );
  }
  rapor.funnel = funnel;
  console.log(
    `[kuyruk] funnel islenen=${rapor.islenen} toplam=${toplam} ${JSON.stringify(funnel)}`
  );

  rapor.yeniIlan = yeniler.length;

  if (yeniler.length > 0 && !testModu) {
    const bildirilecek = ilgilileriSuz(yeniler, tercih);
    if (bildirilecek.length > 0) {
      await yukIlanlariniBildir(bildirilecek);
      rapor.bildirilen = bildirilecek.length;
    }
  }

  rapor.kalan = await prisma.hamMesaj.count({ where: { islendi: false } });
  return rapor;
}

export type GrupDurumu = {
  id: number;
  ad: string;
  kullaniciAdi: string | null;
  uyeSayisi: number | null;
  durum: string;
  aktif: boolean;
  sonTarama: Date | null;
  sonHata: string | null;
  sonMesajId: number | null;
  ilkOkumaYapildi: boolean;
  /** Son 24 saatte kuyruğa alınan mesaj. */
  mesaj24s: number;
  /** Bugün Telegram'dan çekilen (ön filtre öncesi). */
  cekilenBugun: number;
  /** Bugün kuyruğa giren. */
  kuyrukBugun: number;
  /** Son 7 günde kuyruğa giren. */
  mesajHafta: number;
  /** Son 7 günde üretilen ilan. */
  ilanHafta: number;
  /** Bugün ön filtreyle elenen (sebep → adet). */
  elenenBugun: Record<string, number>;
  /** Kuyrukta bekleyen (henüz AI görmemiş) mesaj. */
  bekleyen: number;
  /** Gerçek ilan sayısı — sayaç değil, tablodan sayılır. */
  ilanAdedi: number;
  /** Takipte kaç gün. */
  takipGun: number;
  /** Toplam çekilen ham mesaj. */
  mesajToplam: number;
  /** Son ilan zamanı. */
  sonIlan: Date | null;
  /**
   * Koridor isabet % — 7g satır-rotalarında ≥1 uç koridorda.
   * null = ölçülecek rota yok.
   */
  koridorIsabet: number | null;
  hasatKaynak: string | null;
  oncelik: number;
  /** Tek cümlelik teşhis. */
  teshis: string;
};

function grupTeshisi(g: {
  durum: string;
  aktif: boolean;
  sonHata: string | null;
  sonMesajId: number | null;
  cekilenBugun: number;
  mesaj24s: number;
  bekleyen: number;
  ilanAdedi: number;
  elenenBugun: Record<string, number>;
}): string {
  if (g.durum === "ADAY") return "Aday — üye olunca / Takibe al";
  if (g.durum === "PASIF" || !g.aktif) {
    return g.sonHata?.startsWith("Takip edilmiyor")
      ? g.sonHata
      : g.sonHata
        ? `Takip edilmiyor: ${g.sonHata.slice(0, 80)}`
        : "Takip edilmiyor";
  }
  if (g.sonHata) return `Okuma hatası: ${g.sonHata.slice(0, 80)}`;
  if (!g.sonMesajId) return "İlk okuma hiç yapılmadı";

  const elenenToplam = Object.values(g.elenenBugun).reduce((a, b) => a + b, 0);
  const elenenOzet = Object.entries(g.elenenBugun)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([k, v]) => `${k}:${v}`)
    .join(" ");

  if (g.cekilenBugun === 0 && g.mesaj24s === 0) {
    return "Çekilen 0 — grup sessiz veya sonMesajId yeni mesaj bırakmıyor";
  }
  if (g.cekilenBugun > 0 && elenenToplam > 0 && g.mesaj24s === 0) {
    return `Çekilen ${g.cekilenBugun}, hepsi ön filtrede (${elenenOzet})`;
  }
  if (g.bekleyen > 0) {
    return aiKapaliMi()
      ? `Çekilen var, ${g.bekleyen} kuyrukta — AI_KAPALI, ilan üretilmiyor`
      : `Çekilen var, ${g.bekleyen} kuyrukta AI bekliyor`;
  }
  if (g.ilanAdedi === 0 && (g.mesaj24s > 0 || g.cekilenBugun > 0)) {
    return elenenOzet
      ? `Çekildi, ilan 0 — eleme: ${elenenOzet}`
      : "Çekildi/işlendi, ilan çıkmadı";
  }
  if (g.ilanAdedi > 0) return "OK";
  return "Veri yok";
}

/**
 * Grupların gerçekten okunup okunmadığını gösterir. "0 ilan" tek başına
 * bir şey söylemiyor: grup sessiz de olabilir, mesajları kuyrukta sırasını
 * bekliyor da olabilir. Ayrım panelde görünsün diye ayrı ayrı sayılır.
 */
export async function grupDurumlari(): Promise<GrupDurumu[]> {
  const gruplar = await prisma.ilanKaynagi.findMany({
    where: { tur: TELEGRAM_UYE },
    orderBy: [{ durum: "asc" }, { ad: "asc" }],
  });
  if (gruplar.length === 0) return [];

  const tercih = await aiTercihleriOku();
  const koridor = new Set(koridorIlKumesi(tercih.koridorIller));
  const { sayacBaslangicGaranti, sayacBaslangicDate } = await import(
    "@/lib/ayarlar"
  );
  const sayacGun = await sayacBaslangicGaranti();
  const sayacBas = sayacBaslangicDate(sayacGun);

  const dun = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const yediGunHam = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  // İsabet/ilan: sayaçtan eski veri yok say
  const yediGun = new Date(Math.max(yediGunHam.getTime(), sayacBas.getTime()));
  const ids = gruplar.map((g) => g.id);
  const [
    sonGun,
    haftaMesaj,
    haftaIlan,
    bekleyen,
    ilanlar,
    okumaMap,
    istatMap,
    hamHafta,
  ] = await Promise.all([
    prisma.hamMesaj.groupBy({
      by: ["kaynakId"],
      where: { createdAt: { gte: dun } },
      _count: { _all: true },
    }),
    prisma.hamMesaj.groupBy({
      by: ["kaynakId"],
      where: { createdAt: { gte: yediGun } },
      _count: { _all: true },
    }),
    prisma.yukIlani.groupBy({
      by: ["kaynakId"],
      where: { createdAt: { gte: yediGun } },
      _count: { _all: true },
    }),
    prisma.hamMesaj.groupBy({
      by: ["kaynakId"],
      where: { islendi: false },
      _count: { _all: true },
    }),
    prisma.yukIlani.groupBy({
      by: ["kaynakId"],
      _count: { _all: true },
    }),
    grupOkumaToplu(ids),
    grupIstatistikleri(ids),
    prisma.hamMesaj.findMany({
      where: {
        kaynakId: { in: ids },
        createdAt: { gte: yediGun },
      },
      select: { kaynakId: true, metin: true },
      take: 3000,
    }),
  ]);

  const say = (
    liste: { kaynakId: number | null; _count: { _all: number } }[],
    id: number
  ) => liste.find((x) => x.kaynakId === id)?._count._all ?? 0;

  // Koridor isabet: satırda ≥2 il → en az biri koridorda mı?
  const isabetMap = new Map<number, { hit: number; toplam: number }>();
  const { illeriBul } = await import("@/lib/iller");
  const { satirlaraBol, rotaSatiriMi } = await import(
    "@/lib/kaynaklar/onFiltre"
  );
  for (const h of hamHafta) {
    if (!h.kaynakId) continue;
    let slot = isabetMap.get(h.kaynakId);
    if (!slot) {
      slot = { hit: 0, toplam: 0 };
      isabetMap.set(h.kaynakId, slot);
    }
    for (const satir of satirlaraBol(h.metin)) {
      if (!rotaSatiriMi(satir) && illeriBul(satir).length < 2) continue;
      const iller = illeriBul(satir);
      if (iller.length < 2) continue;
      slot.toplam += 1;
      if (iller.some((il) => koridor.has(il))) slot.hit += 1;
    }
  }

  return gruplar.map((g) => {
    const okuma = okumaMap.get(g.id);
    const istat = istatMap.get(g.id);
    const mesaj24s = say(sonGun, g.id);
    const mesajHafta = say(haftaMesaj, g.id);
    const ilanHafta = say(haftaIlan, g.id);
    const bek = say(bekleyen, g.id);
    const ilanAdedi = say(ilanlar, g.id);
    const cekilenBugun = okuma?.cekilen ?? 0;
    const kuyrukBugun = okuma?.kuyruk ?? 0;
    const elenenBugun = okuma?.elenen ?? {};
    const isb = isabetMap.get(g.id);
    const koridorIsabet =
      isb && isb.toplam > 0
        ? Math.round((100 * isb.hit) / isb.toplam)
        : null;
    const baz = {
      durum: g.durum,
      aktif: g.aktif,
      sonHata: g.sonHata,
      sonMesajId: g.sonMesajId,
      cekilenBugun,
      mesaj24s,
      bekleyen: bek,
      ilanAdedi,
      elenenBugun,
    };
    return {
      id: g.id,
      ad: g.ad,
      kullaniciAdi: g.kullaniciAdi,
      uyeSayisi: g.uyeSayisi,
      durum: g.durum,
      aktif: g.aktif,
      sonTarama: g.sonTarama,
      sonHata: g.sonHata,
      sonMesajId: g.sonMesajId,
      ilkOkumaYapildi: g.sonMesajId !== null,
      mesaj24s,
      cekilenBugun,
      kuyrukBugun,
      mesajHafta,
      ilanHafta,
      elenenBugun,
      bekleyen: bek,
      ilanAdedi,
      takipGun: istat?.takipGun ?? 0,
      mesajToplam: istat?.mesajToplam ?? 0,
      sonIlan: istat?.sonIlan ?? null,
      koridorIsabet,
      hasatKaynak: g.hasatKaynak ?? null,
      oncelik: g.oncelik ?? 0,
      teshis: grupTeshisi(baz),
    };
  });
}

/** İşlenmiş kuyruk kayıtlarını ve eski satır hash'lerini temizler (grupTemizlik 7 günlük verim hesabı için 8 gün tutulur). */
export async function kuyrugaBakim(gunSayisi = 8): Promise<number> {
  const sinir = new Date(Date.now() - gunSayisi * 24 * 60 * 60 * 1000);
  const sonuc = await prisma.hamMesaj.deleteMany({
    where: { islendi: true, createdAt: { lt: sinir } },
  });
  // 7 günden eski satır hash'leri: aynı listenin uzak tekrarı yeniden
  // değerlendirilsin ama tablo şişmesin.
  const hashSinir = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  await prisma.satirHash.deleteMany({ where: { createdAt: { lt: hashSinir } } });
  return sonuc.count;
}

// --- Grup keşfi ---------------------------------------------------------
//
// Gruba katılma işi bilinçli olarak buraya ait değil: katılımı kullanıcı
// kendi kontrolünde yapar. Burada sadece uygun gruplar aday olarak
// kaydedilir, üye olunanlar takibe alınır.

export type KesifGorevi = {
  aktif: boolean;
  sorgular: string[];
  /** Dialog kesilirse ADAY üyeliklerini username ile yeniden doğrula. */
  adayKontrol: { chatId: string; kullaniciAdi: string; baslik: string }[];
};

async function adayKontrolListesi(): Promise<KesifGorevi["adayKontrol"]> {
  const adaylar = await prisma.ilanKaynagi.findMany({
    where: {
      tur: TELEGRAM_UYE,
      durum: "ADAY",
      kullaniciAdi: { not: null },
    },
    orderBy: { uyeSayisi: "desc" },
    take: 40,
    select: { hedef: true, kullaniciAdi: true, ad: true },
  });
  return adaylar
    .filter((a) => a.kullaniciAdi)
    .map((a) => ({
      chatId: a.hedef,
      kullaniciAdi: a.kullaniciAdi as string,
      baslik: a.ad,
    }));
}

/**
 * Her turda sorgu listesinden sıradaki birkaç tanesi denenir.
 * Arama seyrek yapılır: sık global arama hesabı riske atar.
 * Sorgu dönmemesi keşfin kapalı olduğu anlamına gelmez; üyelik
 * senkronu her koşuda çalışır.
 */
export async function kesifGoreviUret(): Promise<KesifGorevi> {
  const tercih = await aiTercihleriOku();
  const adayKontrol = await adayKontrolListesi();
  if (!tercih.telegramUyeAcik) {
    return { aktif: false, sorgular: [], adayKontrol: [] };
  }

  const sonKesif = Date.parse(
    (await ayarOku(AYAR_ANAHTARLARI.telegramKesifZaman)) || ""
  );
  if (Number.isFinite(sonKesif) && Date.now() - sonKesif < KESIF_ARALIGI_MS) {
    // Arama kapalı; üyelik senkronu + ADAY doğrulama devam.
    return { aktif: true, sorgular: [], adayKontrol };
  }
  await ayarYaz(AYAR_ANAHTARLARI.telegramKesifZaman, new Date().toISOString());

  const tumSorgular = aramaSorgulariUret(
    tercih.bolgeler,
    tercih.koridorIller,
    tercih.kesifKoridorKelimeler
  );
  const siraHam = Number(await ayarOku(AYAR_ANAHTARLARI.telegramSorguSira));
  const sira = Number.isFinite(siraHam) && siraHam >= 0 ? siraHam : 0;
  const { kesifSorguDilimi } = await import("@/lib/bolgeler");
  // Panel/API kısa tur: 5 sorgu (cron 20 kullanır)
  const dilim = kesifSorguDilimi(tumSorgular, sira, 5);
  await ayarYaz(
    AYAR_ANAHTARLARI.telegramSorguSira,
    String(dilim.sonrakiSira)
  );

  return { aktif: true, sorgular: dilim.sorgular, adayKontrol };
}

export type BulunanGrup = {
  chatId: string;
  baslik: string;
  kullaniciAdi?: string | null;
  uyeSayisi?: number | null;
  /** Hesap bu gruba üye mi. Üyeyse doğrudan takibe alınır. */
  uye?: boolean;
};

export type DegerlendirmeRaporu = {
  /** Üye olunmayan, katılmaya değer yeni gruplar. */
  yeniAday: number;
  /** Zaten üye olunduğu için doğrudan takibe alınanlar. */
  hazirUyelik: number;
  /** Elle katılınmış, aday listesinden takibe geçenler. */
  terfi: number;
  elenen: number;
};

/**
 * Bulunan grupları değerlendirir:
 * - Üye olunan uygun gruplar takibe alınır.
 * - Daha önce aday kaydedilmiş bir gruba elle katılındıysa takibe geçirilir.
 * - Üye olunmayanlar aday olarak kaydedilir; katılma kararı kullanıcınındır.
 */
export async function adaylariDegerlendir(
  bulunanlar: BulunanGrup[]
): Promise<DegerlendirmeRaporu> {
  const rapor: DegerlendirmeRaporu = {
    yeniAday: 0,
    hazirUyelik: 0,
    terfi: 0,
    elenen: 0,
  };
  const tercih = await aiTercihleriOku();
  if (!tercih.telegramUyeAcik) return rapor;

  const gorulen = new Set<string>();

  // Tek sorguda mevcut kayıtlar: aday listesi yüzlerce satır olabiliyor.
  const tumKayitlar = await prisma.ilanKaynagi.findMany({
    where: { tur: TELEGRAM_UYE },
    select: { id: true, hedef: true, durum: true, kullaniciAdi: true, sonHata: true },
  });
  const kayitli = new Map(tumKayitlar.map((k) => [k.hedef, k]));
  const kayitliKullanici = new Map(
    tumKayitlar
      .filter((k) => k.kullaniciAdi)
      .map((k) => [k.kullaniciAdi!.toLowerCase(), k])
  );

  for (const grup of bulunanlar) {
    const chatId = String(grup.chatId || "").trim();
    const baslik = (grup.baslik || "").trim();
    if (!chatId || !baslik || gorulen.has(chatId)) continue;
    gorulen.add(chatId);

    // Kullanıcı peer id pozitif; kanal/süpergrup negatif (−100…).
    // Kişi hesabı keşif sonucu olarak gelirse ele.
    const chatIdSayi = Number(chatId);
    if (Number.isFinite(chatIdSayi) && chatIdSayi > 0) {
      rapor.elenen += 1;
      continue;
    }
    if (baslik.startsWith("@") && !baslik.slice(1).includes(" ")) {
      // Ham @username başlık — tip doğrulanmamış kişi kalıntısı
      rapor.elenen += 1;
      continue;
    }

    const uye = grup.uye === true;
    const ku = (grup.kullaniciAdi || "").trim().toLowerCase();
    // chatId veya @username ile eşle (dialog/entity id farkı olmasın).
    const mevcut = kayitli.get(chatId) ?? (ku ? kayitliKullanici.get(ku) : undefined);

    if (mevcut) {
      // Elle katılınmış ADAY veya katılım isteği yönetici tarafından onaylanmış PASIF grup:
      const istekOnaylandi =
        mevcut.durum === "PASIF" &&
        /istek|request|onay/i.test(mevcut.sonHata || "");
      if (uye && (mevcut.durum === "ADAY" || istekOnaylandi)) {
        const uygun = yukBasligiMi(baslik);
        await prisma.ilanKaynagi.update({
          where: { id: mevcut.id },
          data: {
            aktif: uygun,
            durum: uygun ? "AKTIF" : "PASIF",
            sonHata: uygun
              ? null
              : "Takip edilmiyor — başlıkta nakliye terimi yok (elle Takibe al).",
            hedef: chatId,
            ad: baslik.slice(0, 120),
            kullaniciAdi: grup.kullaniciAdi || undefined,
          },
        });
        if (uygun) rapor.terfi += 1;
      }
      continue;
    }

    // Üye + yük başlığı → AKTİF. Üye ama alakasız → PASIF (listede kalsın).
    // Üye değil → keşif filtresiyle ADAY veya ele.
    if (uye) {
      const uygun = yukBasligiMi(baslik);
      await prisma.ilanKaynagi.create({
        data: {
          tur: TELEGRAM_UYE,
          hedef: chatId,
          ad: baslik.slice(0, 120),
          aktif: uygun,
          durum: uygun ? "AKTIF" : "PASIF",
          bolge: ilinBolgesi(ilBul(baslik)),
          kullaniciAdi: grup.kullaniciAdi || null,
          uyeSayisi:
            typeof grup.uyeSayisi === "number" && grup.uyeSayisi > 0
              ? grup.uyeSayisi
              : null,
          sonHata: uygun
            ? null
            : "Takip edilmiyor — başlıkta nakliye terimi yok (elle Takibe al).",
        },
      });
      if (uygun) rapor.hazirUyelik += 1;
      continue;
    }

    const karar = grubuDegerlendir(baslik, tercih.bolgeler, tercih.koridorIller);
    if (!karar.uygun) {
      rapor.elenen += 1;
      continue;
    }

    const koridorPuan = koridorBaslikOnceligi(baslik);
    await prisma.ilanKaynagi.create({
      data: {
        tur: TELEGRAM_UYE,
        hedef: chatId,
        ad: baslik.slice(0, 120),
        // aktif=true → otomatik katılım kuyruğu (cron-katil)
        aktif: Boolean(grup.kullaniciAdi),
        durum: "ADAY",
        bolge: karar.bolge,
        kullaniciAdi: grup.kullaniciAdi || null,
        uyeSayisi:
          typeof grup.uyeSayisi === "number" && grup.uyeSayisi > 0
            ? grup.uyeSayisi
            : null,
        oncelik: koridorPuan > 0 ? 10 + koridorPuan : 0,
        hasatKaynak: "arama",
      },
    });
    rapor.yeniAday += 1;
  }

  return rapor;
}
