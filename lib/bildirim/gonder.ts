import { prisma } from "@/lib/prisma";
import { yemIlanMi } from "@/lib/kaynaklar/onFiltre";
import { bildirimCevresindeMi, yerNoktasi } from "@/lib/yakinlik";
import { sadelestir } from "@/lib/iller";
import { aiTercihleriOku } from "@/lib/ayarlar";
import { htmlKacis, telegramGonder, telegramKullanilabilir } from "@/lib/bildirim/telegram";
import { pushGonder, pushKullanilabilir } from "@/lib/bildirim/push";
import {
  LISTE_GUVEN,
  ilgiliMi,
  webIlanGorunurMu,
} from "@/lib/kaynaklar/filtre";
import { tdmKartButonlari } from "@/lib/kaynaklar/telegramDm";
import type { KaydedilenIlan } from "@/lib/kaynaklar/kaydet";
import { karHesapla } from "@/lib/karHesap";
import { tlYaz } from "@/lib/para";
import { donusBasligi, donusEslesmeleriniTara } from "@/lib/donus";
import { aracMerkezi, aracYonleri, konumKosulu } from "@/lib/konum";
import { whatsappMesajUrl } from "@/lib/whatsapp";
import { YENI_ILAN_MS, yeniIlanSinir } from "@/lib/ilanTazelik";
import { telegramKanalBozuk } from "@/lib/kaynaklar/akisDenetim";

/** Telegram arıza kanalının son durumu (ENGELLI ise hata uyarıları kimseye ulaşmıyor). */
export const TELEGRAM_KANAL_DURUM = "telegram_kanal_durum";

/** Arıza kanalı gönderiminin sonucunu ayara işler: 403/engel → ENGELLI, başarı → kayıt silinir. */
async function telegramKanalDurumuIsle(basarili: boolean, hata: string | null): Promise<void> {
  if (basarili) {
    await prisma.ayar.deleteMany({ where: { anahtar: TELEGRAM_KANAL_DURUM } }).catch(() => null);
    return;
  }
  if (!telegramKanalBozuk(hata)) return;
  const deger = JSON.stringify({ durum: "ENGELLI", hata: (hata || "").slice(0, 200), zaman: new Date().toISOString() });
  await prisma.ayar
    .upsert({ where: { anahtar: TELEGRAM_KANAL_DURUM }, create: { anahtar: TELEGRAM_KANAL_DURUM, deger }, update: { deger } })
    .catch(() => null);
}

export type BildirimSonucu = {
  telegram: number;
  push: number;
  hatalar: string[];
  /** Sessiz saatte beklemeye alınan (sabah özeti). */
  ertelenen: number;
  atlanan: number;
  /** Bu turda işlenen (deneme artan). */
  islenen?: number;
  /** 3 denemede vazgeçilen. */
  vazgecilen?: number;
};

/** Gece sessiz: 23:00–07:00 Europe/Istanbul. */
export function bildirimSessizMi(tarih = new Date()): boolean {
  const saat = new Date(tarih.getTime() + 3 * 60 * 60 * 1000).getUTCHours();
  return saat >= 23 || saat < 7;
}

/** Sessiz saatte bile giden acil eşik (anlık tur — kuyruk gece tamamen bekler). */
export const BILDIRIM_ACIL_SKOR = 90;

/** Telegram + push birlikte max deneme; aşınca kuyruktan düşer. */
export const BILDIRIM_MAX_DENEME = 3;

/** Bağımsız tur: tur başına üst sınır. */
export const BILDIRIM_TUR_LIMIT = 5;

function siteAdresi(): string {
  return (
    process.env.SITE_URL ||
    process.env.URL ||
    process.env.DEPLOY_PRIME_URL ||
    ""
  ).replace(/\/$/, "");
}

/** Ortak metin — TG HTML + push düz. */
export function yeniYukMetni(
  ilan: KaydedilenIlan,
  maliyet: {
    yakitLt100: number;
    motorinTl: number;
    sabitTlKm: number;
    hgsTlKm: number;
    tonaj: number;
  },
  html: boolean
): string {
  const rota = `${ilan.nereden || ilan.cikisIl || "?"} → ${ilan.nereye || ilan.varisIl || "?"}`;
  const detay = [
    ilan.tonaj ? `${ilan.tonaj}t` : null,
    ilan.aracTipi,
  ]
    .filter(Boolean)
    .join(" ");
  const kar = karHesapla(ilan, maliyet);
  const fiyat =
    ilan.ucret && ilan.ucret > 0
      ? tlYaz(ilan.ucret)
      : ilan.fiyatTon && ilan.tonaj
        ? `~${tlYaz(ilan.fiyatTon * ilan.tonaj)}`
        : null;
  const net =
    kar.netTl !== null ? `net ${tlYaz(Math.round(kar.netTl * 100))}` : null;
  const firma = ilan.firmaAdi || "FİRMA";
  const tel = ilan.telefon || "";

  const satir1 = ["YENİ YÜK", rota, detay || null, fiyat, net]
    .filter(Boolean)
    .join(" · ");
  const satir2 = [firma, tel].filter(Boolean).join(" · ");

  if (!html) return `${satir1}\n${satir2}`;
  return (
    `<b>YENİ YÜK</b> · ${htmlKacis(rota)}` +
    (detay ? ` · ${htmlKacis(detay)}` : "") +
    (fiyat ? ` · ${htmlKacis(fiyat)}` : "") +
    (net ? ` · ${htmlKacis(net)}` : "") +
    `\n${htmlKacis(firma)}${tel ? ` · ${htmlKacis(tel)}` : ""}`
  );
}

export function kaydaDon(
  i: {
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
    guvenSkoru: number;
    hamMetin: string;
    donusTalebiId: number | null;
    createdAt: Date;
    gonderenUserId?: string | null;
    kaynakMesajId?: number | null;
    hamMesajId?: number | null;
    koridorTipi?: string | null;
    kaynak?: { ad: string | null } | null;
  }
): KaydedilenIlan {
  return {
    id: i.id,
    firmaAdi: i.firmaAdi,
    ilgiliKisi: i.ilgiliKisi,
    telefon: i.telefon,
    nereden: i.nereden,
    nereye: i.nereye,
    cikisIl: i.cikisIl,
    varisIl: i.varisIl,
    ucret: i.ucret,
    fiyatTon: i.fiyatTon,
    tonaj: i.tonaj,
    aracTipi: i.aracTipi,
    aracTipiKod: i.aracTipiKod,
    koridorTipi: i.koridorTipi ?? null,
    guvenSkoru: i.guvenSkoru,
    hamMetin: i.hamMetin,
    donusTalebiId: i.donusTalebiId,
    createdAt: i.createdAt,
    gonderenUserId: i.gonderenUserId ?? null,
    kaynakMesajId: i.kaynakMesajId ?? null,
    hamMesajId: i.hamMesajId ?? null,
    kaynakAd: i.kaynak?.ad ?? null,
  };
}

/**
 * Kayıt akışından çağrılır — GÖNDERMEZ.
 * Bildirim bağımsız cron turunda (bekleyenBildirimleriIsle).
 */
export async function yukIlanlariniBildir(
  ilanlar: KaydedilenIlan[]
): Promise<BildirimSonucu> {
  return {
    telegram: 0,
    push: 0,
    hatalar: [],
    ertelenen: 0,
    atlanan: ilanlar.length,
  };
}

type KuyrukSatir = {
  id: number;
  bildirimDeneme: number;
  bildirimPush: boolean;
  guvenSkoru: number;
  donusTalebiId: number | null;
  gonderenUserId: string | null;
  telefon: string | null;
  kayit: KaydedilenIlan;
};

/**
 * Bağımsız bildirim kuyruğu — cron her 5 dk.
 * - bildirildi=false, deneme < 3, sonGorulme ≤24s, WEB hariç
 * - koridor+araç (ilgiliMi)
 * - gece 23–07: gönderme, biriktir (sabah özeti)
 * - TG fail → bildirildi false; push ayrı bayrak (tekrar push yok)
 * - ikisi de (açıksa) başarılı → bildirildi=true
 */
export async function bekleyenBildirimleriIsle(
  limit = BILDIRIM_TUR_LIMIT
): Promise<BildirimSonucu> {
  const sonuc: BildirimSonucu = {
    telegram: 0,
    push: 0,
    hatalar: [],
    ertelenen: 0,
    atlanan: 0,
    islenen: 0,
    vazgecilen: 0,
  };

  if (bildirimSessizMi()) {
    const bekleyen = await prisma.yukIlani.count({
      where: {
        bildirildi: false,
        bildirimDeneme: { lt: BILDIRIM_MAX_DENEME },
        sonGorulme: { gte: new Date(Date.now() - YENI_ILAN_MS) },
        guvenSkoru: { gte: LISTE_GUVEN },
        durum: { notIn: ["ARSIV", "ELENDI"] },
      },
    });
    sonuc.ertelenen = bekleyen;
    return sonuc;
  }

  // Yolculuk eşleşmesi bildirimden hemen önce: ilan "Düzce'de yük" diye gitsin.
  await donusEslesmeleriniTara().catch((e) =>
    console.warn("[bildirim] donus eslesme", e instanceof Error ? e.message : e)
  );

  const tercih = await aiTercihleriOku();
  // Araç konumu: yalnız bulunduğu il + 60 km çevresinden çıkan yükler
  // Açık sefer varsa merkez boşaltma yeridir (Tosya), yoksa aracın ili
  const { merkez, seferId } = await aracMerkezi();
  const yonler = await aracYonleri();
  // 4 saatten eski paylaşım bildirilmez (gece 23:00 sonrası ilanları sabah 10:00 TR'ye kadar korur)
  const sinir = yeniIlanSinir();
  // Aday havuzu geniş tutulur: uygun olmayan (koridor/araç/yaka) ilanlar işaretlenmediği için
  // her turda en üstte yeniden geliyor, dar havuzda arkadaki uygun yük hiç bildirilmiyordu.
  const adayLimit = 400;

  const ham = await prisma.yukIlani.findMany({
    where: {
      bildirildi: false,
      bildirimDeneme: { lt: BILDIRIM_MAX_DENEME },
      sonGorulme: { gte: sinir },
      guvenSkoru: { gte: LISTE_GUVEN },
      durum: { notIn: ["ARSIV", "ELENDI"] },
      ...konumKosulu(merkez, yonler),
    },
    orderBy: [{ guvenSkoru: "desc" }, { sonGorulme: "desc" }],
    take: adayLimit,
    include: { kaynak: { select: { ad: true, tur: true } } },
  });

  const kuyruk: KuyrukSatir[] = [];
  for (const i of ham) {
    const kayit = kaydaDon(i);
    const siteIlani = i.kaynak?.tur === "WEB";
    const uygun = siteIlani
      ? webIlanGorunurMu(kayit, tercih)
      : ilgiliMi(kayit, tercih);
    // Site/uygulama reklamı ilanları (herisburda, yukvar…) bildirilmez
    // Bulunulan ilin tüm ilçeleri + komşu illerin 55 km içindeki ilçeleri (İzmit, Gölcük gibi uzak ilçeler geçmez)
    const uzak = merkez !== null && !(seferId !== null && i.donusTalebiId === seferId) && !bildirimCevresindeMi(merkez, i);
    if (!uygun || uzak || yemIlanMi(sadelestir(i.hamMetin))) {
      sonuc.atlanan += 1;
      continue;
    }
    kuyruk.push({
      id: i.id,
      bildirimDeneme: i.bildirimDeneme,
      bildirimPush: i.bildirimPush,
      guvenSkoru: i.guvenSkoru,
      donusTalebiId: i.donusTalebiId,
      gonderenUserId: i.gonderenUserId,
      telefon: i.telefon,
      kayit,
    });
    if (kuyruk.length >= Math.max(1, Math.min(limit, 20))) break;
  }

  const kok = siteAdresi();
  // 13.12 patron: yük bildirimi yalnız uygulamaya (push); Telegram yalnız hata uyarıları için.
  const tgGerekli = false;
  const pushGerekli = tercih.pushAcik && pushKullanilabilir();

  // Yolculuk hedefi: "Düzce'de yük bulundu" / "Düzce yakını (40 km): Bolu'da yük"
  const talepIdler = [...new Set(kuyruk.map((s) => s.donusTalebiId).filter((x): x is number => Boolean(x)))];
  const talepYeri = new Map(
    (
      await prisma.donusTalebi.findMany({
        where: { id: { in: talepIdler } },
        select: { id: true, cikis: true, cikisIl: true },
      })
    ).map((t) => [t.id, yerNoktasi(t.cikis)?.il === t.cikisIl ? t.cikis : t.cikisIl])
  );

  for (const satir of kuyruk) {
    sonuc.islenen = (sonuc.islenen || 0) + 1;
    const deneme = satir.bildirimDeneme + 1;
    const ilan = satir.kayit;

    const donusMu = Boolean(satir.donusTalebiId);
    const hedefYer = satir.donusTalebiId ? talepYeri.get(satir.donusTalebiId) : undefined;
    const baslik = donusMu
      ? hedefYer
        ? donusBasligi(hedefYer, ilan)
        : "Dönüş yükü bulundu"
      : "Yeni yük bulundu";
    const metinHtml = donusMu
      ? `<b>${htmlKacis(baslik)}</b>\n` + yeniYukMetni(ilan, tercih.maliyet, true)
      : yeniYukMetni(ilan, tercih.maliyet, true);
    const metinDuz = yeniYukMetni(ilan, tercih.maliyet, false);

    let butonSatirlari: Awaited<ReturnType<typeof tdmKartButonlari>> = null;
    if (satir.gonderenUserId || satir.telefon) {
      try {
        butonSatirlari = await tdmKartButonlari({
          id: satir.id,
          gonderenUserId: satir.gonderenUserId,
          telefon: satir.telefon,
        });
      } catch (e) {
        console.warn(
          "[bildirim] tdmKartButonlari",
          e instanceof Error ? e.message : e
        );
      }
    }

    const panelUrl = kok
      ? `${kok}/ai/yukler?sekme=HEPSI&id=${satir.id}`
      : null;
    const panelButon = panelUrl
      ? { metin: "Panelde Aç", url: panelUrl }
      : null;

    let tgOk = !tgGerekli; // TG kapalıysa kanal tamam sayılır
    if (tgGerekli && tercih.telegramChatId) {
      const satir1 = butonSatirlari?.[0] ? [...butonSatirlari[0]] : [];
      if (panelButon) satir1.push(panelButon);
      const butonlar =
        satir1.length > 0
          ? [satir1]
          : panelButon
            ? [[panelButon]]
            : undefined;

      const cevap = await telegramGonder(
        tercih.telegramChatId,
        metinHtml,
        butonlar
      );

      await prisma.bildirim.create({
        data: {
          kanal: "TELEGRAM",
          hedef: tercih.telegramChatId,
          baslik,
          metin: metinDuz.slice(0, 500),
          durum: cevap.basarili ? "GONDERILDI" : "HATA",
          hata: cevap.hata,
        },
      });

      if (cevap.basarili) {
        tgOk = true;
        sonuc.telegram += 1;
      } else {
        // Bot engellenmişse tekrar denemek boşuna: ilan 3 kez dönüp sırayı tıkıyordu.
        // Telefon bildirimi (push) yine gider; engel kalkınca Telegram kendiliğinden döner.
        tgOk = /bot was blocked|chat not found|user is deactivated/i.test(cevap.hata || "");
        if (cevap.hata) sonuc.hatalar.push(cevap.hata);
      }
    }

    let pushOk = satir.bildirimPush || !pushGerekli;
    if (pushGerekli && !satir.bildirimPush) {
      const ilanUrl = `/ai/yukler?sekme=HEPSI&id=${satir.id}`;
      const cevap = await pushGonder({
        baslik,
        metin: metinDuz.slice(0, 180),
        url: ilanUrl,
        detay: metinDuz,
        butonlar: [
          { etiket: "İlanı aç", url: ilanUrl },
          ...(satir.telefon ? [{ etiket: "Ara", url: `tel:${satir.telefon}` }] : []),
          ...(whatsappMesajUrl(satir.telefon, "")
            ? [{ etiket: "WhatsApp", url: whatsappMesajUrl(satir.telefon, "")! }]
            : []),
        ],
      });
      if (cevap.gonderilen > 0) {
        pushOk = true;
        sonuc.push += cevap.gonderilen;
      } else {
        pushOk = false;
        if (cevap.hata) sonuc.hatalar.push(cevap.hata);
      }
    }

    const tamam = tgOk && pushOk;
    const guncelle: {
      bildirimDeneme: number;
      bildirildi?: boolean;
      bildirimPush?: boolean;
    } = { bildirimDeneme: deneme };

    if (pushOk && !satir.bildirimPush && pushGerekli) {
      guncelle.bildirimPush = true;
    }
    if (tamam) {
      guncelle.bildirildi = true;
      if (pushGerekli) guncelle.bildirimPush = true;
    }

    await prisma.yukIlani.update({
      where: { id: satir.id },
      data: guncelle,
    });

    if (!tamam && deneme >= BILDIRIM_MAX_DENEME) {
      sonuc.vazgecilen = (sonuc.vazgecilen || 0) + 1;
      console.warn(
        `[bildirim] vazgeçildi #${satir.id} deneme=${deneme}` +
          ` tg=${tgOk} push=${pushOk}`
      );
    }
  }

  return sonuc;
}

/**
 * Sessiz saatte biriken (bildirilmemiş) ilanların sabah özeti.
 * Cron: 07:05 Europe/Istanbul. Site ilanı da özetlenir.
 */
export async function sabahOzetBildir(): Promise<{
  adet: number;
  gonderildi: boolean;
}> {
  if (bildirimSessizMi()) {
    return { adet: 0, gonderildi: false };
  }

  const sinir = yeniIlanSinir();
  const { merkez: ozetMerkez, seferId: ozetSefer } = await aracMerkezi();
  const bekleyen = await prisma.yukIlani.findMany({
    where: {
      bildirildi: false,
      bildirimDeneme: { lt: BILDIRIM_MAX_DENEME },
      guvenSkoru: { gte: LISTE_GUVEN },
      sonGorulme: { gte: sinir },
      durum: { in: ["YENI", "ILGILENIYOR"] },
      ...konumKosulu(ozetMerkez, await aracYonleri()),
    },
    orderBy: [{ guvenSkoru: "desc" }, { sonGorulme: "desc" }],
    take: 25,
    include: { kaynak: { select: { ad: true, tur: true } } },
  });

  if (bekleyen.length === 0) return { adet: 0, gonderildi: false };

  const tercih = await aiTercihleriOku();
  const uygun = bekleyen
    .filter((i) => {
      // Tek tek bildirimdeki süzgeçlerin aynısı: konum çevresi dışı ve site reklamı özete girmesin
      if (ozetMerkez && !(ozetSefer !== null && i.donusTalebiId === ozetSefer) && !bildirimCevresindeMi(ozetMerkez, i)) return false;
      if (yemIlanMi(sadelestir(i.hamMetin))) return false;
      const kayit = kaydaDon(i);
      return i.kaynak?.tur === "WEB"
        ? webIlanGorunurMu(kayit, tercih)
        : ilgiliMi(kayit, tercih);
    })
    .map(kaydaDon);

  if (uygun.length === 0) return { adet: 0, gonderildi: false };

  // Sabah: önce özet, sonra aynı turda tek tek de deneyebilir —
  // özet yeterli; kuyruk 5 dk sonra tek tek de dener. Özet sonrası
  // işaretleme YOK — bekleyenBildirimleriIsle gün içinde tek tek göndersin.
  // Kullanıcı "07:05'te tek özet" istedi → özet gönder + bildirildi=true.

  const kok = siteAdresi();
  const ozetSatirlar = uygun.slice(0, 12).map((i) => {
    const rota = `${i.cikisIl || i.nereden || "?"}→${i.varisIl || i.nereye || "?"}`;
    return `• ${htmlKacis(rota)}${i.firmaAdi ? ` · ${htmlKacis(i.firmaAdi)}` : ""} · %${i.guvenSkoru}`;
  });

  const metin =
    `<b>Sabah özeti</b> — gece biriken ${uygun.length} yük\n\n` +
    ozetSatirlar.join("\n") +
    (uygun.length > 12 ? `\n… +${uygun.length - 12} daha` : "");

  let tgOk = false;
  // Sabah özeti de yük bildirimi → yalnız uygulama (13.12)
  if (false as boolean) {
    const cevap = await telegramGonder(
      tercih.telegramChatId!,
      metin,
      kok
        ? [{ metin: "Listeye git", url: `${kok}/ai/yukler` }]
        : undefined
    );
    tgOk = cevap.basarili;
  }

  let pushOk = false;
  if (tercih.pushAcik && pushKullanilabilir()) {
    const cevap = await pushGonder({
      baslik: `Sabah: ${uygun.length} yük`,
      metin: ozetSatirlar[0]?.replace(/<[^>]+>/g, "") || "Gece biriken yükler",
      url: "/ai/yukler",
    });
    pushOk = cevap.gonderilen > 0;
  }

  // Özet gittiğinde kuyruğu kapat (çift bildirim olmasın).
  if (tgOk || pushOk) {
    await prisma.yukIlani.updateMany({
      where: { id: { in: uygun.map((i) => i.id) } },
      data: { bildirildi: true, bildirimPush: true },
    });
    return { adet: uygun.length, gonderildi: true };
  }

  return { adet: uygun.length, gonderildi: false };
}

/**
 * Bugün TELEGRAM kanalında HATA olan bildirim sayısı — günde 1 özet.
 * Cron: gunluk-rapor (20:30) çağırır.
 */
export async function bildirimHataOzetiGonder(): Promise<{
  adet: number;
  gonderildi: boolean;
}> {
  const tr = new Date(Date.now() + 3 * 60 * 60 * 1000);
  const gunBas = new Date(
    Date.UTC(tr.getUTCFullYear(), tr.getUTCMonth(), tr.getUTCDate()) -
      3 * 60 * 60 * 1000
  );

  const adet = await prisma.bildirim.count({
    where: {
      kanal: "TELEGRAM",
      durum: "HATA",
      createdAt: { gte: gunBas },
    },
  });
  if (adet === 0) return { adet: 0, gonderildi: false };

  const tercih = await aiTercihleriOku();
  if (
    !tercih.telegramAcik ||
    !tercih.telegramChatId ||
    !telegramKullanilabilir()
  ) {
    return { adet, gonderildi: false };
  }

  const cevap = await telegramGonder(
    tercih.telegramChatId,
    `Bugün ${adet} bildirim gönderilemedi`
  );
  await telegramKanalDurumuIsle(cevap.basarili, cevap.hata);
  return { adet, gonderildi: cevap.basarili };
}

/**
 * Serbest metinli tekil bildirim (günlük analiz gibi).
 * sadeceTelegram=true iken dönüş: Telegram'a gerçekten gitti mi (kapalı / chatId yok / 403 → false).
 * Çağıran susturma anahtarını yalnız true ise tam süreyle yazmalı.
 */
export async function bilgiBildir(
  baslik: string,
  metin: string,
  yol = "/",
  /** Bildirim kutusundaki işlem düğmeleri (ör. Ara) */
  butonlar?: { etiket: string; url: string }[],
  /** true: yalnız Telegram (uygulama bildirimi / gelen kutusu yok) — sistem arızaları için */
  sadeceTelegram = false
): Promise<boolean> {
  const tercih = await aiTercihleriOku();
  const kok = siteAdresi();

  // Telegram yalnız hata/arıza uyarıları (sadeceTelegram=true) için; diğerleri uygulamaya
  if (sadeceTelegram && tercih.telegramAcik && tercih.telegramChatId && telegramKullanilabilir()) {
    const cevap = await telegramGonder(
      tercih.telegramChatId,
      `<b>${htmlKacis(baslik)}</b>\n\n${htmlKacis(metin).slice(0, 3500)}`,
      kok ? [{ metin: "Uygulamada aç", url: `${kok}${yol}` }] : undefined
    );

    await prisma.bildirim.create({
      data: {
        kanal: "TELEGRAM",
        hedef: tercih.telegramChatId,
        baslik,
        metin: metin.slice(0, 500),
        durum: cevap.basarili ? "GONDERILDI" : "HATA",
        hata: cevap.hata,
      },
    });
    await telegramKanalDurumuIsle(cevap.basarili, cevap.hata);
    return cevap.basarili;
  }

  // 13.12 patron: "hata mesajları uygulamadan gelmesin, sadece Telegram"
  if (sadeceTelegram) return false;
  if (tercih.pushAcik && pushKullanilabilir()) {
    await pushGonder({ baslik, metin: metin.slice(0, 200), url: yol, detay: metin, butonlar });
  } else {
    // Push kapalıyken de uygulama içi kutuda görünsün
    const { gelenKutusunaEkle } = await import("@/lib/bildirim/gelenKutusu");
    await gelenKutusunaEkle({ baslik, metin, url: yol, butonlar });
  }
  return true;
}
