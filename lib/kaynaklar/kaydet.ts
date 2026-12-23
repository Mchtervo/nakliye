import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { CozulmusIlan } from "@/lib/ai/ilanCozumle";
import { kucukAracYukuMu } from "@/lib/arac";
import { aiTercihleriOku } from "@/lib/ayarlar";
import { ilBul, sadelestir } from "@/lib/iller";
import { yakaKaydaUygunMu } from "@/lib/istanbulYaka";
import { koridorIlKumesi, koridorKaydaAlinirMi,
  ucundaKoridorDisiIlVarMi, koridorTipiBelirle } from "@/lib/koridor";
import { parcaYukMu } from "@/lib/kaynaklar/parcaYuk";
import { kaliteRedSebebi } from "@/lib/kaynaklar/kaliteKapisi";
import { rotaSatiriniBul, rotaSatirSayisi } from "@/lib/kaynaklar/rotaDogrula";
import { ilanYurtDisiMi } from "@/lib/kaynaklar/yurtDisi";
import { guvenliKirp } from "@/lib/metin";
import { paylasimSay } from "@/lib/paylasimSayac";
import { gorusmeKuyrugaAl } from "@/lib/kaynaklar/waGorusme";
import { numaraAnahtari, yanlisNumaralar } from "@/lib/kaynaklar/yanlisNumara";

/** Aynı rota tekrarında yeni kayıt açmama / hash kova penceresi. */
export const DEDUP_PENCERE_MS = 48 * 60 * 60 * 1000;

export type KaydedilenIlan = {
  id: number;
  firmaAdi: string | null;
  ilgiliKisi: string | null;
  telefon: string | null;
  nereden: string | null;
  nereye: string | null;
  cikisIl: string | null;
  varisIl: string | null;
  ucret: number | null;
  fiyatTon: number | null;
  tonaj: number | null;
  aracTipi: string | null;
  aracTipiKod: string | null;
  aracUzunluk?: number | null;
  koridorTipi?: string | null;
  guvenSkoru: number;
  hamMetin: string;
  donusTalebiId: number | null;
  createdAt: Date;
  kaynakAd?: string | null;
  gonderenUserId?: string | null;
  kaynakMesajId?: number | null;
  hamMesajId?: number | null;
};

export type KaydetRaporu = {
  yeniler: KaydedilenIlan[];
  /** Aynı hash/rota 48s içinde → yenileme, yeni satır yok. */
  dedupAtlanan: number;
  /** create öncesi cikis/varis yok. */
  rotaYok: number;
  /** create catch / unique race dışı hata. */
  kayitHatasi: number;
  /** Numara yok — listeye alınmaz. */
  telefonYok: number;
  /** Kalite kapısına takılan ilan sayısı (ELENDI kaydı olarak iz bırakılır). */
  kaliteRed: number;
  /** hamMesajId → kalite kapısı sebebi (kuyruk hata metni / sayaç için). */
  kaliteRedSebepleri: Map<number, string>;
};

/** İlçe→il sonrası normalize (Temelli→Ankara, Gebze→Kocaeli). */
export function ilaniRotaNormalize(ilan: CozulmusIlan): CozulmusIlan {
  const cikisIl =
    ilBul(ilan.cikisIl) || ilBul(ilan.nereden) || ilan.cikisIl;
  const varisIl =
    ilBul(ilan.varisIl) || ilBul(ilan.nereye) || ilan.varisIl;
  return { ...ilan, cikisIl, varisIl };
}

const ILCE_GURULTU = new Set(["merkez", "osb", "ili", "ilcesi", "yukleme", "yuklemeli", "bosaltma", "iner", "yukler", "cikisli", "teslim", "organize", "sanayi"]);

/**
 * Yer metnindeki ilçe/semt anahtarı (ilk anlamlı kelime; il adı ve dolgu kelimeler atılır).
 * "KAYSERİ → TUZLA" ile "KAYSERİ → ARNAVUTKÖY" aynı il çiftine düşüp tek kayda eziliyordu.
 */
export function ilceAnahtar(yer: string | null | undefined, il: string | null | undefined): string {
  const ilSade = sadelestir(il ?? "");
  for (const k of sadelestir(yer ?? "").split(" ")) {
    if (k.length < 3 || /[0-9]/.test(k) || ILCE_GURULTU.has(k)) continue;
    if (ilSade && (ilSade.startsWith(k) || k.startsWith(ilSade.slice(0, 5)))) continue;
    return k;
  }
  return "";
}

/** İki ilçe anahtarı çelişiyor mu? Biri boşsa çelişki yok. */
function ilceCelisiyor(a: string, b: string): boolean {
  return Boolean(a) && Boolean(b) && a !== b;
}

/** Mutlak 48s kova — süre dolunca aynı rota yeni dedupHash alır (@unique kırılmaz). */
export function dedupKova(tarih = new Date()): number {
  return Math.floor(tarih.getTime() / DEDUP_PENCERE_MS);
}

/**
 * Rota bazlı dedup — ham yer adı YOK, sadece normalize il + 48s kova.
 * Anahtar: telefon | çıkış_il | varış_il | fiyat | b{kova}
 */
export function dedupHashUret(ilan: CozulmusIlan, _hamMetin?: string): string {
  const n = ilaniRotaNormalize(ilan);
  const fiyat = n.ucret ?? n.fiyatTon ?? 0;
  const cekirdek = [
    n.telefon ?? "",
    sadelestir(n.cikisIl ?? ""),
    sadelestir(n.varisIl ?? ""),
    String(fiyat),
    ilceAnahtar(n.nereden, n.cikisIl),
    ilceAnahtar(n.nereye, n.varisIl),
    `b${dedupKova()}`,
  ].join("|");

  return createHash("sha256").update(cekirdek).digest("hex").slice(0, 40);
}

/** 48 saat içinde aynı tel+rota (fiyat fark etmez; ilçe→il sonrası). */
async function mevcutRota48s(
  ilan: CozulmusIlan
): Promise<{ id: number; durum: string } | null> {
  const n = ilaniRotaNormalize(ilan);
  if (!n.cikisIl || !n.varisIl) return null;
  const sinir = new Date(Date.now() - DEDUP_PENCERE_MS);
  const rota = {
    cikisIl: n.cikisIl,
    varisIl: n.varisIl,
    durum: { notIn: ["YUKE_DONDU", "ALINDI"] },
    sonGorulme: { gte: sinir },
  };

  if (n.telefon) {
    const ayniTel = await prisma.yukIlani.findFirst({
      where: { ...rota, telefon: n.telefon },
      orderBy: { sonGorulme: "desc" },
      select: { id: true, durum: true },
    });
    if (ayniTel) {
      // Aynı kişinin aynı il çiftine farklı ilçeli yükleri ayrı ilandır
      const cIlce = ilceAnahtar(n.nereden, n.cikisIl);
      const vIlce = ilceAnahtar(n.nereye, n.varisIl);
      const adaylar = await prisma.yukIlani.findMany({
        where: { ...rota, telefon: n.telefon },
        orderBy: { sonGorulme: "desc" },
        take: 15,
        select: { id: true, durum: true, nereden: true, nereye: true },
      });
      const uyan = adaylar.find(
        (a) =>
          !ilceCelisiyor(cIlce, ilceAnahtar(a.nereden, n.cikisIl)) &&
          !ilceCelisiyor(vIlce, ilceAnahtar(a.nereye, n.varisIl))
      );
      return uyan ? { id: uyan.id, durum: uyan.durum } : null;
    }
    // Daha önce telefonsuz kaydedilmiş aynı rota
    return prisma.yukIlani.findFirst({
      where: { ...rota, telefon: null },
      orderBy: { sonGorulme: "desc" },
      select: { id: true, durum: true },
    });
  }

  return prisma.yukIlani.findFirst({
    where: { ...rota, telefon: null },
    orderBy: { sonGorulme: "desc" },
    select: { id: true, durum: true },
  });
}

async function rotayiYenile(
  id: number,
  ilan: CozulmusIlan,
  hamMetin: string,
  kaynakId: number | null,
  kimlik?: {
    gonderenUserId?: string | null;
    kaynakMesajId?: number | null;
    hamMesajId?: number | null;
    paylasim?: Date;
  }
): Promise<{ revived: boolean }> {
  const n = ilaniRotaNormalize(ilan);
  const mevcut = await prisma.yukIlani.findUnique({
    where: { id },
    select: { durum: true, sonGorulme: true },
  });
  // ARSIV/ELENDI tekrar görünce YENİ'ye çek — yoksa panel boş kalır.
  const revived =
    mevcut?.durum === "ARSIV" || mevcut?.durum === "ELENDI";

  await prisma.yukIlani.update({
    where: { id },
    data: {
      // Eski mesaj yeni görülmeyi geri almasın
      sonGorulme: new Date(Math.max(mevcut?.sonGorulme.getTime() ?? 0, (kimlik?.paylasim ?? new Date()).getTime())),
      hamMetin: guvenliKirp(hamMetin, 4000),
      firmaAdi: n.firmaAdi ?? undefined,
      ilgiliKisi: n.ilgiliKisi ?? undefined,
      telefon: n.telefon ?? undefined,
      nereden: n.nereden ?? undefined,
      nereye: n.nereye ?? undefined,
      cikisIl: n.cikisIl ?? undefined,
      varisIl: n.varisIl ?? undefined,
      // Fiyatsız tekrar paylaşım eski fiyatı silmesin
      ...(n.ucret != null || n.fiyatTon != null
        ? { ucret: n.ucret, fiyatTon: n.fiyatTon, fiyatBelirsiz: n.fiyatBelirsiz }
        : {}),
      tonaj: n.tonaj ?? undefined,
      aracTipi: n.aracTipi ?? undefined,
      aracTipiKod: n.aracTipiKod ?? undefined,
      aracUzunluk: n.aracUzunluk ?? undefined,
      koridorTipi: n.koridorTipi ?? undefined,
      yukTipi: n.yukTipi ?? undefined,
      guvenSkoru: n.guvenSkoru,
      yuklemeTarihi: n.yuklemeTarihi ?? undefined,
      ...(revived
        ? {
            durum: "YENI",
            bildirildi: false,
            bildirimDeneme: 0,
            bildirimPush: false,
          }
        : {}),
      ...(kaynakId ? { kaynakId } : {}),
      ...(kimlik?.gonderenUserId
        ? { gonderenUserId: kimlik.gonderenUserId }
        : {}),
      ...(kimlik?.kaynakMesajId != null
        ? { kaynakMesajId: kimlik.kaynakMesajId }
        : {}),
      ...(kimlik?.hamMesajId != null ? { hamMesajId: kimlik.hamMesajId } : {}),
    },
  });
  if (kimlik?.gonderenUserId || kimlik?.hamMesajId != null || revived) {
    console.log(
      `[kaydet] yenile #${id}${revived ? " ARSIV→YENI" : ""} uid=${kimlik?.gonderenUserId || "-"} ` +
        `hamMesajId=${kimlik?.hamMesajId ?? "-"} tgMsg=${kimlik?.kaynakMesajId ?? "-"}`
    );
  }
  return { revived };
}

async function yenileVeBelkiBildir(
  id: number,
  ilan: CozulmusIlan,
  hamMetin: string,
  kaynakId: number | null,
  kimlik: {
    gonderenUserId?: string | null;
    kaynakMesajId?: number | null;
    hamMesajId?: number | null;
    paylasim?: Date;
  },
  yeniler: KaydedilenIlan[]
): Promise<void> {
  const onceki = await prisma.yukIlani.findUnique({
    where: { id },
    select: { bildirildi: true, durum: true },
  });
  const { revived } = await rotayiYenile(id, ilan, hamMetin, kaynakId, kimlik);
  if (ilan.telefon) {
    await gorusmeKuyrugaAl(id).catch(() => null);
  }
  // ARSIV canlanması VEYA daha önce bildirim tamamlanmamış (TG fail + push OK) → tekrar dene
  if (!revived && onceki?.bildirildi !== false) return;
  const kayit = await prisma.yukIlani.findUnique({ where: { id } });
  if (!kayit) return;
  yeniler.push({
    id: kayit.id,
    firmaAdi: kayit.firmaAdi,
    ilgiliKisi: kayit.ilgiliKisi,
    telefon: kayit.telefon,
    nereden: kayit.nereden,
    nereye: kayit.nereye,
    cikisIl: kayit.cikisIl,
    varisIl: kayit.varisIl,
    ucret: kayit.ucret,
    fiyatTon: kayit.fiyatTon,
    tonaj: kayit.tonaj,
    aracTipi: kayit.aracTipi,
    aracTipiKod: kayit.aracTipiKod,
    aracUzunluk: kayit.aracUzunluk,
    koridorTipi: kayit.koridorTipi,
    guvenSkoru: kayit.guvenSkoru,
    hamMetin: kayit.hamMetin,
    donusTalebiId: kayit.donusTalebiId,
    createdAt: kayit.createdAt,
    gonderenUserId: kayit.gonderenUserId,
    kaynakMesajId: kayit.kaynakMesajId,
    hamMesajId: kayit.hamMesajId,
  });
}

/** Aktif dönüş taleplerinden bu ilana uyanı bulur. */
async function donusTalebiEslestir(
  ilan: CozulmusIlan
): Promise<number | null> {
  const n = ilaniRotaNormalize(ilan);
  if (!n.cikisIl || !n.varisIl) return null;

  const tam = await prisma.donusTalebi.findFirst({
    where: { aktif: true, cikisIl: n.cikisIl, varisIl: n.varisIl },
    orderBy: { createdAt: "desc" },
  });
  if (tam) return tam.id;

  // Soft: varıştan çıkan her yük → açık talebe bağla
  const soft = await prisma.donusTalebi.findFirst({
    where: { aktif: true, cikisIl: n.cikisIl },
    orderBy: { createdAt: "desc" },
  });
  return soft?.id ?? null;
}

/**
 * İlanları kaydeder; yeni eklenenleri + dedup sayacını döndürür.
 * 48s kova hash: süre dolunca aynı rota yeni YukIlani satırı üretir.
 */

/**
 * Aynı ilanlariKaydet turu içinde tekrar kontrolü:
 * - Aynı telefon + aynı rota → tekrar
 * - Aynı mesaj (hamMesajId) içinde birden çok telefon verilmişse aynı rota → tek kayıt
 * - Yalnız telefonsuz ve hamMesajId'siz (düz web tablosu) satırlarda aynı rota çifti → tekrar
 * Farklı telefonlu iki ayrı komisyoncu aynı güzergâha ilan attığında İKİSİ DE kaydedilir.
 */
export function batchRotaTekrariMi(
  batchRota: Set<string>,
  ilan: { telefon?: string | null; cikisIl?: string | null; varisIl?: string | null; nereden?: string | null; nereye?: string | null },
  hamMesajId?: number | null
): boolean {
  const ilce = `${ilceAnahtar(ilan.nereden, ilan.cikisIl)}>${ilceAnahtar(ilan.nereye, ilan.varisIl)}`;
  const rotaKey = `${ilce}|${ilan.telefon || ""}|${ilan.cikisIl || ""}|${ilan.varisIl || "_"}`;
  if (batchRota.has(rotaKey)) return true;

  // Aynı mesajda aynı il çifti tek ilan: "Mersin → Kütahya Gediz / Aslanapa / Hisarcık" 5 ayrı kayıt olmasın
  const mesajRotaKey =
    hamMesajId != null ? `m${hamMesajId}|${ilan.cikisIl || ""}|${ilan.varisIl || "_"}` : null;
  if (mesajRotaKey && batchRota.has(mesajRotaKey)) return true;

  if (!ilan.telefon && hamMesajId == null && ilan.varisIl) {
    const rotaSonek = `|${ilan.cikisIl || ""}|${ilan.varisIl}`;
    if ([...batchRota].some((k) => k.endsWith(rotaSonek))) return true;
  }

  batchRota.add(rotaKey);
  if (mesajRotaKey) batchRota.add(mesajRotaKey);
  return false;
}

export async function ilanlariKaydet(
  kaynakId: number | null,
  bulunanlar: {
    ilan: CozulmusIlan;
    hamMetin: string;
    gonderenUserId?: string | null;
    kaynakMesajId?: number | null;
    hamMesajId?: number | null;
  }[],
  opts?: {
    /** Varsayılan YENI. Tonaj aşımı vb. için ELENDI. */
    durum?: string;
  }
): Promise<KaydetRaporu> {
  const yeniler: KaydedilenIlan[] = [];
  let dedupAtlanan = 0;
  let rotaYok = 0;
  let kayitHatasi = 0;
  let telefonYok = 0;
  let kaliteRedSayisi = 0;
  const kaliteRedSebepleri = new Map<number, string>();
  const batchRota = new Set<string>();
  const hedefDurum = opts?.durum || "YENI";
  const elendiMi = hedefDurum === "ELENDI";
  const yanlislar = await yanlisNumaralar();
  const { koridorIller, seferCikisIller } = await aiTercihleriOku();
  const aktifKoridor = new Set(koridorIlKumesi(koridorIller));
  // İlan her zaman PAYLAŞIM anıyla yaşlanır (geç okunan/geç işlenen mesaj "yeni" görünmesin, bildirilmesin)
  const hamIdler = bulunanlar.map((b) => b.hamMesajId).filter((id): id is number => id != null);
  const gecPaylasim = new Map<number, Date>();
  if (hamIdler.length > 0) {
    const gec = await prisma.hamMesaj.findMany({
      where: { id: { in: hamIdler }, mesajZamani: { lt: new Date() } },
      select: { id: true, mesajZamani: true },
    });
    for (const m of gec) if (m.mesajZamani) gecPaylasim.set(m.id, m.mesajZamani);
  }

  for (const {
    ilan: hamIlan,
    hamMetin,
    gonderenUserId,
    kaynakMesajId,
    hamMesajId,
  } of bulunanlar) {
    const ilan = ilaniRotaNormalize(hamIlan);
    if ((ilan.telefon || "").replace(/\D/g, "").length < 10) {
      telefonYok += 1;
      continue;
    }
    if (yanlislar.has(numaraAnahtari(ilan.telefon))) {
      console.log(`[kaydet] yanlış numara listesinde: ${ilan.telefon}`);
      continue;
    }
    // Çift uç zorunluluğu + yurt dışı kapısı: hem çıkış hem varış Türkiye içinde belli olmalı!
    if (!ilan.cikisIl || !ilan.varisIl || ilanYurtDisiMi(ilan, hamMetin)) {
      rotaYok += 1;
      console.log(
        `[kaydet] rotaYok/yurtDisi hamMesaj=#${hamMesajId ?? "-"} ` +
          `${ilan.nereden || "?"}→${ilan.nereye || "?"}`
      );
      continue;
    }
    // Merkezi küçük araç / parça yük kapısı: web/bot dahil hiçbir kanaldan kamyonet, Isuzu, on teker, kırkayak veya parça palet kayda giremez!
    const ilgiliSatir =
      (ilan.nereden && ilan.nereye ? rotaSatiriniBul(ilan.nereden, ilan.nereye, hamMetin) : null) ||
      (hamMetin.length < 400 && rotaSatirSayisi(hamMetin) <= 1 ? hamMetin : null);
    if (kucukAracYukuMu(ilan, ilgiliSatir) || parcaYukMu(ilan, hamMetin)) {
      continue;
    }
    // Son kalite kapısı: aynı il, liste karışması, 40 ayak / 10 teker / kısa / frigo (satırın kendisine bakar)
    const kaliteRed = kaliteRedSebebi(ilan, hamMetin, ilgiliSatir);
    if (kaliteRed) {
      console.log(`[kaydet] KALITE_RED (${kaliteRed}) hamMesaj=#${hamMesajId ?? "-"} ${ilan.cikisIl}→${ilan.varisIl}`);
      // Zaten ELENDI yolundaysa (tonaj/araç) eski davranış: sessizce geç
      if (elendiMi) continue;
    }
    // Merkezi koridor + İstanbul Anadolu yakası kapısı: web/bot/yuklegel dahil hiçbir kanaldan koridor dışı ilan kayda giremez!
    if (aktifKoridor.size > 0) {
      ilan.koridorTipi = koridorTipiBelirle(aktifKoridor, ilan.cikisIl, ilan.varisIl, seferCikisIller);
      if (
        !koridorKaydaAlinirMi(aktifKoridor, ilan.cikisIl, ilan.varisIl, seferCikisIller) ||
        ucundaKoridorDisiIlVarMi(aktifKoridor, ilan.nereden, ilan.nereye, seferCikisIller) ||
        !yakaKaydaUygunMu(
          {
            cikisIl: ilan.cikisIl,
            varisIl: ilan.varisIl,
            nereden: ilan.nereden,
            nereye: ilan.nereye,
            hamMetin,
          },
          aktifKoridor
        )
      ) {
        continue;
      }
    }

    if (kaliteRed) {
      // İz bırak: yanlış eleme panelde (Şüpheli) ve sayaçta görünsün. Koridor içi olanlar yazılır.
      kaliteRedSayisi += 1;
      if (hamMesajId != null && !kaliteRedSebepleri.has(hamMesajId)) kaliteRedSebepleri.set(hamMesajId, kaliteRed);
      await kaliteRedKaydet(kaynakId, ilan, hamMetin, kaliteRed, {
        gonderenUserId,
        kaynakMesajId,
        hamMesajId,
      }).catch((e) =>
        console.error(`[kaydet] kalite ELENDI kaydı hamMesaj=#${hamMesajId ?? "-"}:`, e instanceof Error ? e.message : e)
      );
      continue;
    }

    if (batchRotaTekrariMi(batchRota, ilan, hamMesajId)) {
      dedupAtlanan += 1;
      continue;
    }

    const dedupHash = dedupHashUret(ilan);
    const kimlik = {
      gonderenUserId,
      kaynakMesajId,
      hamMesajId,
      paylasim: hamMesajId != null ? gecPaylasim.get(hamMesajId) : undefined,
    };

    const ayniHash = await prisma.yukIlani.findUnique({
      where: { dedupHash },
      select: { id: true, durum: true },
    });
    if (ayniHash) {
      if (ayniHash.durum === "ALINDI" || ayniHash.durum === "YUKE_DONDU") {
        if (elendiMi) {
          dedupAtlanan += 1;
          continue;
        }
        // Kapanmış seferin kaydını ezme; hash'ini kenara çek ki yeni ilan standart dedupHash'i devralsın (P2002 yok + kopyalar yeni ilanda toplanır!)
        await prisma.yukIlani.update({
          where: { id: ayniHash.id },
          data: { dedupHash: `kapandi:${ayniHash.id}:${Date.now()}` },
        });
      } else {
        if (elendiMi) {
          // Canlı tır ilanını (YENI / ILETISIME_GECILDI / ALINDI) sonradan gelen kamyonet/parça ilanı ezmesin!
          if (ayniHash.durum === "ELENDI" || ayniHash.durum === "ARSIV") {
            await prisma.yukIlani.update({
              where: { id: ayniHash.id },
              data: {
                durum: "ELENDI",
                bildirildi: true,
                sonGorulme: new Date(),
                tonaj: ilan.tonaj ?? undefined,
                hamMetin: guvenliKirp(
                  (hamMetin.startsWith("[")
                    ? hamMetin
                    : `[elendi] ${hamMetin}`
                  ).slice(0, 4000),
                  4000
                ),
              },
            });
          }
        } else {
          await yenileVeBelkiBildir(
            ayniHash.id,
            ilan,
            hamMetin,
            kaynakId,
            kimlik,
            yeniler
          );
        }
        dedupAtlanan += 1;
        continue;
      }
    }

    const yakin = await mevcutRota48s(ilan);
    if (yakin) {
      if (elendiMi) {
        if (yakin.durum === "ELENDI" || yakin.durum === "ARSIV") {
          await prisma.yukIlani.update({
            where: { id: yakin.id },
            data: {
              durum: "ELENDI",
              bildirildi: true,
              sonGorulme: new Date(),
              tonaj: ilan.tonaj ?? undefined,
              hamMetin: guvenliKirp(
                (hamMetin.startsWith("[")
                  ? hamMetin
                  : `[elendi] ${hamMetin}`
                ).slice(0, 4000),
                4000
              ),
            },
          });
        }
      } else {
        await yenileVeBelkiBildir(
          yakin.id,
          ilan,
          hamMetin,
          kaynakId,
          kimlik,
          yeniler
        );
      }
      dedupAtlanan += 1;
      continue;
    }

    const donusTalebiId = elendiMi ? null : await donusTalebiEslestir(ilan);
    const simdi = new Date();

    try {
      const kayit = await prisma.yukIlani.create({
        data: {
          kaynakId,
          hamMetin: guvenliKirp(
            elendiMi && !hamMetin.startsWith("[")
              ? `[elendi] ${hamMetin}`
              : hamMetin,
            4000
          ),
          firmaAdi: ilan.firmaAdi,
          ilgiliKisi: ilan.ilgiliKisi,
          telefon: ilan.telefon,
          nereden: ilan.nereden,
          nereye: ilan.nereye,
          cikisIl: ilan.cikisIl,
          varisIl: ilan.varisIl,
          yuklemeTarihi: ilan.yuklemeTarihi,
          ucret: ilan.ucret,
          fiyatTon: ilan.fiyatTon,
          fiyatBelirsiz: ilan.fiyatBelirsiz,
          tonaj: ilan.tonaj,
          aracTipi: ilan.aracTipi,
          aracTipiKod: ilan.aracTipiKod,
          aracUzunluk: ilan.aracUzunluk,
          koridorTipi: ilan.koridorTipi,
          yukTipi: ilan.yukTipi,
          guvenSkoru: ilan.guvenSkoru,
          durum: hedefDurum,
          bildirildi: elendiMi,
          dedupHash,
          donusTalebiId,
          sonGorulme: (hamMesajId != null && gecPaylasim.get(hamMesajId)) || simdi,
          gonderenUserId: gonderenUserId || null,
          kaynakMesajId: kaynakMesajId ?? null,
          hamMesajId: hamMesajId ?? null,
        },
      });

      console.log(
        `[kaydet] ${hedefDurum} #${kayit.id} ${kayit.cikisIl}→${kayit.varisIl} ` +
          `uid=${kayit.gonderenUserId || "-"} hamMesajId=${kayit.hamMesajId ?? "-"} ` +
          `tgMsg=${kayit.kaynakMesajId ?? "-"}` +
          (elendiMi ? " sebep=tonaj aşımı" : "")
      );

      if (donusTalebiId) {
        await prisma.donusTalebi.update({
          where: { id: donusTalebiId },
          data: { eslesmeAdet: { increment: 1 }, sonKontrol: new Date() },
        });
      }

      if (!elendiMi) {
        await gorusmeKuyrugaAl(kayit.id).catch((e) => {
          console.error(
            `[kaydet] wa kuyruk #${kayit.id}:`,
            e instanceof Error ? e.message : e
          );
        });
      }

      if (elendiMi) continue;

      // Kişi başına kalıcı paylaşım sayacı (ilan 6 saatte silinse de sayı kalır)
      await paylasimSay(kayit).catch((e) =>
        console.error(`[kaydet] paylasim sayac #${kayit.id}:`, e instanceof Error ? e.message : e)
      );

      yeniler.push({
        id: kayit.id,
        firmaAdi: kayit.firmaAdi,
        ilgiliKisi: kayit.ilgiliKisi,
        telefon: kayit.telefon,
        nereden: kayit.nereden,
        nereye: kayit.nereye,
        cikisIl: kayit.cikisIl,
        varisIl: kayit.varisIl,
        ucret: kayit.ucret,
        fiyatTon: kayit.fiyatTon,
        tonaj: kayit.tonaj,
        aracTipi: kayit.aracTipi,
        aracTipiKod: kayit.aracTipiKod,
        aracUzunluk: kayit.aracUzunluk,
        koridorTipi: kayit.koridorTipi,
        guvenSkoru: kayit.guvenSkoru,
        hamMetin: kayit.hamMetin,
        donusTalebiId: kayit.donusTalebiId,
        createdAt: kayit.createdAt,
        gonderenUserId: kayit.gonderenUserId,
        kaynakMesajId: kayit.kaynakMesajId,
        hamMesajId: kayit.hamMesajId,
      });
    } catch (e) {
      const yarisan = await prisma.yukIlani.findUnique({
        where: { dedupHash },
        select: { id: true, durum: true },
      });
      if (yarisan) {
        dedupAtlanan += 1;
        if (elendiMi) {
          if (yarisan.durum === "ELENDI" || yarisan.durum === "ARSIV") {
            await prisma.yukIlani.update({
              where: { id: yarisan.id },
              data: {
                durum: "ELENDI",
                bildirildi: true,
                sonGorulme: new Date(),
              },
            });
          }
        } else {
          await yenileVeBelkiBildir(
            yarisan.id,
            ilan,
            hamMetin,
            kaynakId,
            kimlik,
            yeniler
          );
        }
      } else {
        kayitHatasi += 1;
        console.error(
          `[kaydet] kayitHatasi hamMesaj=#${hamMesajId ?? "-"} ` +
            `${ilan.cikisIl}→${ilan.varisIl}: ` +
            (e instanceof Error ? e.message : e)
        );
      }
    }
  }

  return {
    yeniler,
    dedupAtlanan,
    rotaYok,
    kayitHatasi,
    telefonYok,
    kaliteRed: kaliteRedSayisi,
    kaliteRedSebepleri,
  };
}

/** Kalite kapısı ELENDI kaydının ham metni: "[kalite: sebep] ..." (Şüpheli sekmesinde sebep görünsün). */
export function kaliteRedHamMetni(hamMetin: string, sebep: string): string {
  return guvenliKirp(`[kalite: ${sebep}] ${hamMetin}`, 4000);
}

/**
 * Kalite kapısına takılan ilanı ELENDI olarak saklar (bildirim yok, WA kuyruğu yok).
 * Aynı dedupHash'li kayıt zaten varsa (canlı ilan ya da önceki ELENDI) dokunulmaz: canlı ilan ezilmez,
 * eski ELENDI diriltilmez.
 */
async function kaliteRedKaydet(
  kaynakId: number | null,
  ilan: CozulmusIlan,
  hamMetin: string,
  sebep: string,
  kimlik: { gonderenUserId?: string | null; kaynakMesajId?: number | null; hamMesajId?: number | null }
): Promise<void> {
  const dedupHash = dedupHashUret(ilan);
  const mevcut = await prisma.yukIlani.findUnique({ where: { dedupHash }, select: { id: true } });
  if (mevcut) return;
  try {
    await prisma.yukIlani.create({
      data: {
        kaynakId,
        hamMetin: kaliteRedHamMetni(hamMetin, sebep),
        firmaAdi: ilan.firmaAdi,
        ilgiliKisi: ilan.ilgiliKisi,
        telefon: ilan.telefon,
        nereden: ilan.nereden,
        nereye: ilan.nereye,
        cikisIl: ilan.cikisIl,
        varisIl: ilan.varisIl,
        yuklemeTarihi: ilan.yuklemeTarihi,
        ucret: ilan.ucret,
        fiyatTon: ilan.fiyatTon,
        fiyatBelirsiz: ilan.fiyatBelirsiz,
        tonaj: ilan.tonaj,
        aracTipi: ilan.aracTipi,
        aracTipiKod: ilan.aracTipiKod,
        aracUzunluk: ilan.aracUzunluk,
        koridorTipi: ilan.koridorTipi,
        yukTipi: ilan.yukTipi,
        guvenSkoru: Math.min(ilan.guvenSkoru ?? 40, 40),
        durum: "ELENDI",
        bildirildi: true,
        dedupHash,
        sonGorulme: new Date(),
        gonderenUserId: kimlik.gonderenUserId || null,
        kaynakMesajId: kimlik.kaynakMesajId ?? null,
        hamMesajId: kimlik.hamMesajId ?? null,
      },
    });
  } catch (e) {
    // Aynı anda yazılan eş kayıt (P2002) — iz zaten var
    const yarisan = await prisma.yukIlani.findUnique({ where: { dedupHash }, select: { id: true } });
    if (!yarisan) throw e;
  }
}

