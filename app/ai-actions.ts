"use server";

import { yoneticiIslemi } from "@/lib/yetki";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { aktifBaglam } from "@/lib/baglam";
import { anaPrisma } from "@/lib/prismaAna";
import { uyeIlanDurumYaz } from "@/lib/uyeIlan";
import { whatsappMesajUrl } from "@/lib/whatsapp";
import { AYAR_ANAHTARLARI, ayarYaz } from "@/lib/ayarlar";
import { aracKodlariCozumle } from "@/lib/arac";
import { bolgeCozumle } from "@/lib/bolgeler";
import { ilBul } from "@/lib/iller";
import { VARSAYILAN_KORIDOR_ILLER } from "@/lib/koridor";
import { tlKurusaCevir } from "@/lib/para";
import { kaynaklariTara } from "@/lib/kaynaklar/tarama";
import { butceKesiminiAc, GUNLUK_LIMIT_ANAHTAR } from "@/lib/ai/butce";
import { adayFirmalariBul } from "@/lib/ai/firmaBul";
import { gunlukAnaliziUret } from "@/lib/ai/gunlukAnaliz";
import { testIzniDurum, testIzniVer } from "@/lib/ai/testIzin";
import { aiTestOnMesajCalistir } from "@/lib/ai/testOnMesaj";
import type { KaynakTuru } from "@/lib/kaynaklar/tip";

export type AiSonuc = { hata: string } | { bilgi: string } | null;

/** Ayarlar: ilan okuma modeli (EVREN önce / doğrudan Claude-birincil). Yalnız yönetici. */
export async function ilanModeliDegistir(mod: "EVREN" | "NANO"): Promise<void> {
  await yoneticiIslemi();
  const { ILAN_MODELI_ANAHTAR, ilanModeliOnbellekSifirla } = await import("@/lib/ai/ilanCozumle");
  if (mod === "EVREN") {
    const deger = "evren_zorla:gemma-4-31b";
    await prisma.ayar.upsert({ where: { anahtar: ILAN_MODELI_ANAHTAR }, create: { anahtar: ILAN_MODELI_ANAHTAR, deger }, update: { deger } });
  } else {
    await prisma.ayar.deleteMany({ where: { anahtar: ILAN_MODELI_ANAHTAR } });
  }
  ilanModeliOnbellekSifirla();
  revalidatePath("/ayarlar");
}

/** Yük ekranı: WhatsApp eşleme kodu dolduysa sunucuya girmeden yenisini iste. */
export async function whatsappYeniKodIste(): Promise<void> {
  await yoneticiIslemi();
  const { waYeniKodIste } = await import("@/lib/kaynaklar/daemonNabiz");
  await waYeniKodIste();
  revalidatePath("/ai/yukler");
}

/** Ayarlar: Telegram test bildirimi. */
export async function testBildirimGonder(): Promise<AiSonuc> {
  await yoneticiIslemi();
  const { aiTercihleriOku } = await import("@/lib/ayarlar");
  const { telegramGonder, telegramKullanilabilir, htmlKacis } = await import(
    "@/lib/bildirim/telegram"
  );
  const { bildirimSessizMi } = await import("@/lib/bildirim/gonder");
  const { prisma } = await import("@/lib/prisma");

  if (!telegramKullanilabilir()) {
    return { hata: "TELEGRAM_BOT_TOKEN yok — VPS .env kontrol et." };
  }
  const tercih = await aiTercihleriOku();
  if (!tercih.telegramChatId) {
    return {
      hata: "telegram_chat_id yok — bota özelden /baglan yaz.",
    };
  }
  if (!tercih.telegramAcik) {
    return { hata: "Telegram bildirimi kapalı — ayarlardan aç." };
  }

  const sessiz = bildirimSessizMi();
  const metin =
    `<b>Yük Avcısı — test bildirimi</b>\n` +
    `${htmlKacis(
      new Date().toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })
    )}\n` +
    `Sessiz saat: <b>${sessiz ? "EVET (23–07)" : "hayır"}</b>\n` +
    `Bu mesajı görüyorsan bildirim yolu açık.`;

  const cevap = await telegramGonder(tercih.telegramChatId, metin);
  await prisma.bildirim.create({
    data: {
      kanal: "TELEGRAM",
      hedef: tercih.telegramChatId,
      baslik: "Test bildirimi",
      metin: "panel test",
      durum: cevap.basarili ? "GONDERILDI" : "HATA",
      hata: cevap.hata,
    },
  });

  revalidatePath("/ayarlar");
  if (!cevap.basarili) {
    return { hata: cevap.hata || "Telegram gönderilemedi." };
  }
  return {
    bilgi: "Test bildirimi Telegram'a gitti — sohbetini kontrol et.",
  };
}

/** Ayarlar: Web Push test bildirimi. */
export async function testPushGonder(): Promise<AiSonuc> {
  await yoneticiIslemi();
  const { aiTercihleriOku } = await import("@/lib/ayarlar");
  const { pushGonder, pushKullanilabilir } = await import("@/lib/bildirim/push");
  const { prisma } = await import("@/lib/prisma");

  if (!pushKullanilabilir()) {
    return {
      hata: "VAPID anahtarları yok — VPS .env (npm run push:kur).",
    };
  }

  const abone = await prisma.pushAbone.count();
  if (abone === 0) {
    return {
      hata: "Kayıtlı cihaz yok — önce «Bu cihazda bildirimi aç».",
    };
  }

  const tercih = await aiTercihleriOku();
  if (!tercih.pushAcik) {
    return {
      hata: "Telefon bildirimi kapalı — ayarlardan «Telefon bildirimi (push)» aç.",
    };
  }

  const cevap = await pushGonder({
    baslik: "Yük Avcısı — test push",
    metin: new Date().toLocaleString("tr-TR", {
      timeZone: "Europe/Istanbul",
    }),
    url: "/ai/yukler",
  });

  revalidatePath("/ayarlar");
  if (cevap.gonderilen === 0) {
    return { hata: cevap.hata || "Push gönderilemedi." };
  }
  return {
    bilgi: `Test push ${cevap.gonderilen} cihaza gitti — bildirime dokununca Yükler açılır.`,
  };
}

/** AI_KAPALI iken 1 adet 10'luk test hakkı (30 dk). tavanUsd varsayılan $0.05. */
export async function aiTestIzniVer(tavanUsd = 0.05): Promise<AiSonuc> {
  await yoneticiIslemi();
  const { bitisMs, tavanUsd: tavan } = await testIzniVer(30, tavanUsd);
  const durum = await testIzniDurum();
  revalidatePath("/ayarlar");
  return {
    bilgi:
      `1 test izni verildi (tavan $${tavan.toFixed(2)}, kalan ${durum.dakikaKalan} dk, ` +
      `bitiş ${new Date(bitisMs).toLocaleTimeString("tr-TR")}). ` +
      `Şimdi «10 mesaj işle»ye bas. Tavan aşılınca test durur; izin bitince sıfırlanır.`,
  };
}

function metinOku(deger: FormDataEntryValue | null): string {
  return typeof deger === "string" ? deger.trim() : "";
}

const ILAN_DURUMLARI = [
  "YENI",
  "ILGILENIYOR",
  "ILETISIME_GECILDI",
  "PAZARLIKTA",
  "CEVAP_YOK",
  "ELENDI",
  "YUKE_DONDU",
  "ALINDI",
  "ARSIV",
];

async function uyeMi(): Promise<boolean> {
  return (await aktifBaglam()).uyeId !== null;
}

/** Ortak ilan (ana şema) gerçekten var mı: üye durumu boşa yazılmasın. */
async function ortakIlanVar(id: number): Promise<boolean> {
  return Boolean(await anaPrisma.yukIlani.findUnique({ where: { id }, select: { id: true } }));
}

export async function ilanDurumGuncelle(
  id: number,
  durum: string
): Promise<void> {
  if (!Number.isInteger(id) || id <= 0) return;
  if (!ILAN_DURUMLARI.includes(durum)) return;
  const { aktifBaglam } = await import("@/lib/baglam");
  if ((await aktifBaglam()).rol === "anonim") return;

  // Üye: durum kendi defterine; yöneticinin ilan durumu değişmez
  if (await uyeMi()) {
    if (await ortakIlanVar(id)) await uyeIlanDurumYaz(id, durum);
    revalidatePath("/ai/yukler");
    return;
  }

  await prisma.yukIlani
    .update({
      where: { id },
      data: {
        durum,
        ...(durum === "ALINDI" || durum === "YUKE_DONDU"
          ? { dedupHash: `kapandi:${id}:${Date.now()}` }
          : {}),
      },
    })
    .catch(() => null);

  if (durum === "ALINDI") {
    try {
      const { donusTalebiIlanAlindi } = await import("@/lib/donus");
      const { yukIlanlariniBildir } = await import("@/lib/bildirim/gonder");
      const r = await donusTalebiIlanAlindi(id);
      if (r.eslesen.length > 0) await yukIlanlariniBildir(r.eslesen);
    } catch (e) {
      console.error("[ilanDurumGuncelle] ALINDI donus", e);
    }
  }

  revalidatePath("/ai/yukler");
  revalidatePath("/ai/donus");
}

/** WhatsApp mesajı üret (cache 24s). Sadece butona basınca AI. */
export async function ilanMesajHazirla(
  id: number
): Promise<
  | { ok: true; metin: string; cache: boolean; waUrl: string | null }
  | { ok: false; hata: string }
> {
  await yoneticiIslemi();
  if (!Number.isInteger(id) || id <= 0) {
    return { ok: false, hata: "Geçersiz ilan." };
  }
  try {
    const { ilanWhatsappMesaji } = await import("@/lib/ai/whatsappMesaj");
    const r = await ilanWhatsappMesaji(id);
    return { ok: true, ...r };
  } catch (e) {
    return {
      ok: false,
      hata: e instanceof Error ? e.message : "Mesaj üretilemedi.",
    };
  }
}

/** Panel / bildirim: Bilgi Sor — Telegram kuyruk veya WhatsApp link. Modal yok. */
/** Yönetici WhatsApp düğmesi: hazır soru sunucudaki WhatsApp'tan gider, cevap takip edilir, cevapta bildirim. */
export async function ilanWaSor(id: number): Promise<{ ok: boolean; mesaj: string }> {
  if (!Number.isInteger(id) || id <= 0) return { ok: false, mesaj: "Geçersiz ilan." };
  const b = await aktifBaglam();
  if (b.rol !== "admin" || (await uyeMi())) return { ok: false, mesaj: "Otomatik sorma yalnız yönetici için." };
  // Sunucu WhatsApp'ı yazmaz (03.12 kısıtlama). Buton artık kendi WhatsApp'ını açıyor.
  return { ok: false, mesaj: "Otomatik yazma kapalı — kendi WhatsApp'ından yaz." };
}

export async function ilanBilgiSor(id: number): Promise<
  | { ok: true; kanal: "telegram"; mesaj: string }
  | { ok: true; kanal: "whatsapp"; mesaj: string; waUrl: string }
  | { ok: false; mesaj: string; kanal?: undefined; waUrl?: undefined }
> {
  if (!Number.isInteger(id) || id <= 0) {
    return { ok: false, mesaj: "Geçersiz ilan." };
  }
  const { aktifBaglam } = await import("@/lib/baglam");
  if ((await aktifBaglam()).rol === "anonim") {
    return { ok: false, mesaj: "Oturum gerekli." };
  }
  // Üye: yöneticinin Telegram hesabı kullanılmaz; üyenin kendi WhatsApp'ı açılır
  if (await uyeMi()) {
    const ilan = await anaPrisma.yukIlani.findUnique({ where: { id }, select: { telefon: true, nereden: true, nereye: true } });
    const waUrl = ilan?.telefon
      ? whatsappMesajUrl(ilan.telefon, `Merhaba, ${ilan.nereden || ""} → ${ilan.nereye || ""} yükü için yazıyorum. Yük duruyor mu? Fiyat ve tonaj nedir?`)
      : null;
    if (!waUrl) return { ok: false, mesaj: "İlanda geçerli telefon yok." };
    await uyeIlanDurumYaz(id, "ILETISIME_GECILDI");
    return { ok: true, kanal: "whatsapp", mesaj: "WhatsApp açılıyor", waUrl };
  }
  try {
    const ilan = await prisma.yukIlani.findUnique({
      where: { id },
      select: { gonderenUserId: true, telefon: true },
    });
    if (!ilan) return { ok: false, mesaj: "İlan yok." };

    if (ilan.gonderenUserId) {
      const { tdmBilgiSor } = await import("@/lib/kaynaklar/telegramDm");
      const r = await tdmBilgiSor(id);
      if (r.ok) {
        // Client toast'ı silmesin diye revalidatePath burada yok;
        // durum DB'de güncellenir, sayfa yenilenince görünür.
      }
      return r.ok
        ? { ok: true, kanal: "telegram", mesaj: r.mesaj || "✅ Gönderildi" }
        : { ok: false, mesaj: r.mesaj || "Gönderilemedi" };
    }

    // Yönetici: WhatsApp açılmaz — hazır soru sunucudaki WhatsApp'tan otomatik gider, cevap takip edilir
    if (ilan.telefon) {
      const { manuelSoruKuyrugaAl, yazmaModu } = await import("@/lib/kaynaklar/waGorusme");
      if (yazmaModu() !== "kapali") {
        const r = await manuelSoruKuyrugaAl(id);
        return r.ok ? { ok: true, kanal: "telegram", mesaj: `✅ ${r.mesaj}` } : { ok: false, mesaj: r.mesaj };
      }
    }
    if (ilan.telefon) {
      const { ilanIletisimMesaji } = await import("@/lib/ai/whatsappMesaj");
      const r = await ilanIletisimMesaji(id);
      if (!r.waUrl) {
        return {
          ok: false,
          mesaj: "Telegram kimliği yok; telefon WhatsApp için geçersiz.",
        };
      }
      await prisma.yukIlani
        .update({ where: { id }, data: { durum: "ILETISIME_GECILDI" } })
        .catch(() => null);
      return {
        ok: true,
        kanal: "whatsapp",
        mesaj: "Telegram kimliği yok, WhatsApp açılıyor",
        waUrl: r.waUrl,
      };
    }

    return { ok: false, mesaj: "İletişim bilgisi bulunamadı" };
  } catch (e) {
    console.error("[ilanBilgiSor]", e);
    return {
      ok: false,
      mesaj: e instanceof Error ? e.message : "Bilgi sorulamadı.",
    };
  }
}

/** @deprecated — ilanBilgiSor kullan */
export async function ilanTelegramDmGonder(
  id: number
): Promise<{ ok: boolean; mesaj: string }> {
  const r = await ilanBilgiSor(id);
  return { ok: r.ok, mesaj: r.mesaj };
}

/** WhatsApp açıldı / kopyalandı → ILETISIME_GECILDI */
/** İlana bakıldı (detay / mesaj açıldı ya da arandı): kartta "Bakıldı" görünsün. */
export async function ilanBakildi(id: number): Promise<void> {
  if (!Number.isInteger(id) || id <= 0) return;
  const { aktifBaglam } = await import("@/lib/baglam");
  if ((await aktifBaglam()).rol === "anonim") return;
  const { ilanBakildiYaz } = await import("@/lib/bakilanIlan");
  await ilanBakildiYaz(id).catch(() => null);
}

export async function ilanIletisimeGecildi(id: number): Promise<void> {
  if (!Number.isInteger(id) || id <= 0) return;
  await ilanBakildi(id);
  const { aktifBaglam } = await import("@/lib/baglam");
  if ((await aktifBaglam()).rol === "anonim") return;
  if (await uyeMi()) {
    if (await ortakIlanVar(id)) await uyeIlanDurumYaz(id, "ILETISIME_GECILDI");
    revalidatePath("/ai/yukler");
    return;
  }
  await prisma.yukIlani
    .update({ where: { id }, data: { durum: "ILETISIME_GECILDI" } })
    .catch(() => null);
  revalidatePath("/ai/yukler");
  revalidatePath("/ai/donus");
}

/**
 * Sahte / yanlış numara: numarayı engeller.
 * Yönetici → herkes için kara liste. Üye → kendi listesi (+ yöneticiye şikâyet düşer;
 * iki farklı üye engellerse numara herkes için kara listeye girer).
 */
export async function ilanYanlisNumara(id: number): Promise<{ genele: boolean }> {
  if (!Number.isInteger(id) || id <= 0) return { genele: false };
  const { aktifBaglam } = await import("@/lib/baglam");
  const { anaPrisma } = await import("@/lib/prismaAna");
  const b = await aktifBaglam();
  if (b.rol === "anonim") return { genele: false };
  const ilan = await anaPrisma.yukIlani.findUnique({ where: { id }, select: { telefon: true } });
  if (!ilan?.telefon) return { genele: false };
  const yn = await import("@/lib/kaynaklar/yanlisNumara");
  if (b.rol === "admin" || b.rol === "sistem") {
    await yn.yanlisNumaraIsaretle(ilan.telefon);
    revalidatePath("/ai/yukler");
    revalidatePath("/ayarlar");
    return { genele: true };
  }
  if (b.yoneticiGoruyor || b.uyeId === null) return { genele: false };
  const r = await yn.uyeNumaraEngelle(b.uyeId, ilan.telefon);
  // Yönetici şikâyetler ekranında görsün
  await anaPrisma.ilanSikayet
    .upsert({
      where: { ilanId_uyeId: { ilanId: id, uyeId: b.uyeId } },
      create: { ilanId: id, uyeId: b.uyeId, neden: "YANLIS_NUMARA", not: "Numara engellendi" },
      update: {},
    })
    .catch(() => null);
  const { uyeIlanDurumYaz } = await import("@/lib/uyeIlan");
  await uyeIlanDurumYaz(id, "ELENDI");
  revalidatePath("/ai/yukler");
  revalidatePath("/profil");
  return r;
}

/** Engeli kaldır (üye: kendi listesi; yönetici: genel liste). */
export async function numaraEngelKaldir(numara: string): Promise<void> {
  const { aktifBaglam } = await import("@/lib/baglam");
  const b = await aktifBaglam();
  if (b.rol === "anonim") return;
  const yn = await import("@/lib/kaynaklar/yanlisNumara");
  if (b.rol === "admin" || b.rol === "sistem") await yn.yanlisNumaraKaldir(numara);
  else if (!b.yoneticiGoruyor && b.uyeId !== null) await yn.uyeNumaraEngelKaldir(b.uyeId, numara);
  revalidatePath("/ai/yukler");
  revalidatePath("/profil");
  revalidatePath("/ayarlar");
}

export async function ilanSil(id: number): Promise<void> {
  if (!Number.isInteger(id) || id <= 0) return;
  const { aktifBaglam } = await import("@/lib/baglam");
  if ((await aktifBaglam()).rol === "anonim") return;
  // Üye ortak ilanı silemez; yalnız kendi listesinden gizler
  if (await uyeMi()) {
    if (await ortakIlanVar(id)) await uyeIlanDurumYaz(id, "ELENDI");
    revalidatePath("/ai/yukler");
    return;
  }
  await prisma.yukIlani.delete({ where: { id } }).catch(() => null);
  revalidatePath("/ai/yukler");
  revalidatePath("/ai/donus");
}

export async function eskiIlanlariTemizle(): Promise<void> {
  await yoneticiIslemi();
  if (await uyeMi()) return;
  // 6 saati geçen ilanları siler
  const { eskiIlanlariArsivle } = await import("@/lib/ilanTazelik");
  await eskiIlanlariArsivle();
  revalidatePath("/ai/yukler");
}

export async function simdiTara(): Promise<void> {
  // Tarama yöneticinin kaynaklarıyla arka planda sürer; üyede yalnız liste tazelenir
  if (await uyeMi()) {
    revalidatePath("/ai/yukler");
    return;
  }
  await kaynaklariTara(4);
  revalidatePath("/ai/yukler");
  revalidatePath("/ai/donus");
  revalidatePath("/");
}

export async function kaynakEkle(
  _oncekiDurum: AiSonuc,
  formData: FormData
): Promise<AiSonuc> {
  await yoneticiIslemi();
  const tur = metinOku(formData.get("tur")) as KaynakTuru;
  if (tur !== "WEB" && tur !== "AI_ARAMA") {
    return { hata: "Kaynak türü geçersiz." };
  }

  const hedef = metinOku(formData.get("hedef"));
  if (!hedef) return { hata: "Adres veya arama sorgusu gir." };

  if (tur === "WEB") {
    try {
      const url = new URL(hedef);
      if (url.protocol !== "https:" && url.protocol !== "http:") {
        return { hata: "Adres http veya https ile başlamalı." };
      }
    } catch {
      return { hata: "Geçerli bir adres gir (https://... şeklinde)." };
    }
  }

  const ad = metinOku(formData.get("ad")) || hedef.slice(0, 60);

  const mevcut = await prisma.ilanKaynagi.findUnique({
    where: { tur_hedef: { tur, hedef } },
  });
  if (mevcut) return { hata: "Bu kaynak zaten ekli." };

  await prisma.ilanKaynagi.create({ data: { tur, ad, hedef } });
  revalidatePath("/ayarlar");
  return { bilgi: "Kaynak eklendi. İlk tarama en geç 15 dakika içinde." };
}

/** Ayarlar: yapıştırılan chat.whatsapp.com linklerini ADAY sırasına (en öne) yazar. */
export async function waDavetEkle(
  _oncekiDurum: AiSonuc,
  formData: FormData
): Promise<AiSonuc> {
  await yoneticiIslemi();
  const { ELLE_ONCELIK, KATILIM_GUNLUK, whatsappLinkleri, whatsappDavetiniKaydet } = await import(
    "@/lib/kaynaklar/whatsapp"
  );
  const metin = String(formData.get("linkler") ?? "");
  const linkler = whatsappLinkleri(metin);
  if (linkler.length === 0) {
    return { hata: "Link bulunamadı. Grup (chat.whatsapp.com/...) veya kanal (whatsapp.com/channel/...) linklerini yapıştır." };
  }
  let yeni = 0;
  let mevcut = 0;
  for (const l of linkler) {
    try {
      const s = await whatsappDavetiniKaydet(l.kod, "Elle eklendi", l.tip, ELLE_ONCELIK);
      if (s === "yeni") yeni += 1;
      else mevcut += 1;
    } catch {
      mevcut += 1;
    }
  }
  revalidatePath("/ayarlar");
  return {
    bilgi: `${yeni} yeni link sıraya alındı${mevcut ? `, ${mevcut} tanesi zaten vardı (önceliği öne alındı)` : ""}. Numara günde en fazla ${KATILIM_GUNLUK.grup} gruba girer, ${KATILIM_GUNLUK.kanal} kanal takip eder; elle eklenenler önce.`,
  };
}

/** Ayarlar: Yedek Facebook hesabının Cookie-Editor JSON çerezlerini ücretsiz okuyucuya kaydeder. */
export async function fbCerezKaydet(
  _oncekiDurum: AiSonuc,
  formData: FormData
): Promise<AiSonuc> {
  await yoneticiIslemi();
  const { fbOturumKaydet } = await import("@/lib/kaynaklar/facebook");
  const metin = String(formData.get("cerezJson") ?? "");
  try {
    const sonuc = fbOturumKaydet(metin);
    await prisma.ayar.deleteMany({
      where: {
        anahtar: {
          in: ["fb_grup_liste_zaman", "fb_oturum_uyari_gun", "fb_kesif_zaman", "fb_katilim_mola_bitis"],
        },
      },
    });
    revalidatePath("/ayarlar");
    return {
      bilgi: `Facebook oturumu kaydedildi (${sonuc.cerezSayisi} çerez, hesap #${sonuc.kullaniciId}). İlk 20 dakikalık turda yük gruplarını otomatik bulup okumaya ve spamsız katılmaya başlayacak.`,
    };
  } catch (e) {
    return {
      hata: e instanceof Error ? e.message : "Facebook çerezleri kaydedilemedi.",
    };
  }
}

/** Ayarlar: Kayıtlı Facebook oturum dosyasını sunucudan anında siler (okuyucuyu durdurur). */
export async function fbOturumKaldir(): Promise<AiSonuc> {
  await yoneticiIslemi();
  const { fbOturumSil } = await import("@/lib/kaynaklar/facebook");
  fbOturumSil();
  revalidatePath("/ayarlar");
  return {
    bilgi: "Facebook oturumu sunucudan tamamen silindi. Okuyucu durduruldu.",
  };
}

export async function kaynakDurumDegistir(id: number): Promise<void> {
  await yoneticiIslemi();
  const kaynak = await prisma.ilanKaynagi.findUnique({ where: { id } });
  if (!kaynak) return;

  const acik = !kaynak.aktif;
  await prisma.ilanKaynagi.update({
    where: { id },
    data: { aktif: acik, durum: acik ? "AKTIF" : "PASIF" },
  });
  revalidatePath("/ayarlar");
}

/** ADAY / PASIF / çıkılmış grubu elle takibe al (otomatik susturma/çıkış istisnasına da ekler). */
export async function kaynakTakibeAl(id: number): Promise<void> {
  await yoneticiIslemi();
  if (!Number.isInteger(id) || id <= 0) return;
  const mevcut = await prisma.ilanKaynagi.findUnique({
    where: { id },
    select: { tur: true, hasatKaynak: true },
  });
  const fbCikilmisti =
    mevcut?.tur === "FACEBOOK_GRUP" && mevcut.hasatKaynak === "FB çıkıldı";
  await prisma.ilanKaynagi
    .update({
      where: { id },
      data: {
        aktif: true,
        durum: "AKTIF",
        sonHata: null,
        ...(fbCikilmisti ? { hasatKaynak: "FB keşif (herkese açık)" } : {}),
      },
    })
    .catch(() => null);
  const { sessizligiKaldir } = await import("@/lib/kaynaklar/verimsizKaynak");
  await sessizligiKaldir(id).catch(() => null);
  revalidatePath("/ayarlar");
}

export async function kaynakSil(id: number): Promise<void> {
  await yoneticiIslemi();
  await prisma.ilanKaynagi.delete({ where: { id } }).catch(() => null);
  revalidatePath("/ayarlar");
}

export async function aiTercihKaydet(
  _oncekiDurum: AiSonuc,
  formData: FormData
): Promise<AiSonuc> {
  await yoneticiIslemi();
  /** Hepsi ya hiçbiri — hata varsa DB'ye hiç yazma. */
  const kaydedilmedi = (alan: string) =>
    `${alan} hatalı — hiçbir ayar kaydedilmedi.`;

  const sehirHam = metinOku(formData.get("sehir"));
  const sehir = sehirHam ? ilBul(sehirHam) : null;
  if (sehirHam && !sehir) {
    return { hata: kaydedilmedi("Şehir alanı") };
  }

  const rotalar = metinOku(formData.get("rotalar"))
    .split(/[,\n]/)
    .map((r) => r.trim())
    .filter(Boolean)
    .slice(0, 20)
    .join(",");

  const minUcretHam = metinOku(formData.get("minUcret"));
  const minUcret = minUcretHam ? tlKurusaCevir(minUcretHam) : 0;
  if (minUcretHam && minUcret === null) {
    return { hata: kaydedilmedi("Alt ücret sınırı") };
  }

  const bolgeler = bolgeCozumle(
    formData.getAll("bolgeler").map(String).join(",")
  ).join(",");

  const aracTipleri = aracKodlariCozumle(
    formData.getAll("aracTipleri").map(String).join(",")
  ).join(",");

  const tonajHam = metinOku(formData.get("maxTonaj"));
  const maxTonaj = tonajHam ? Number(tonajHam.replace(/\D/g, "")) : 0;
  if (tonajHam && (!Number.isFinite(maxTonaj) || maxTonaj <= 0 || maxTonaj > 50)) {
    return { hata: kaydedilmedi("Max tonaj (1–50 olmalı)") };
  }

  const anaUsHam = metinOku(formData.get("anaUs"));
  const anaUs = anaUsHam ? ilBul(anaUsHam) : null;
  if (anaUsHam && !anaUs) {
    return { hata: kaydedilmedi("Ana üs") };
  }

  const ekIllerHam = metinOku(formData.get("ekIller"));
  const ekIllerParca = ekIllerHam
    .split(/[,\n]/)
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 40);
  const ekIllerCozulmus: string[] = [];
  for (const p of ekIllerParca) {
    const il = ilBul(p);
    if (!il) {
      return { hata: kaydedilmedi(`Ek il («${p}»)`) };
    }
    ekIllerCozulmus.push(il);
  }

  const koridorHam = metinOku(formData.get("koridorIller"));
  const koridorParca = koridorHam
    .split(/[,\n;]/)
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 81);
  const koridorCozulmus: string[] = [];
  if (koridorParca.length === 0) {
    koridorCozulmus.push(...VARSAYILAN_KORIDOR_ILLER);
  } else {
    for (const p of koridorParca) {
      const il = ilBul(p);
      if (!il) {
        return { hata: kaydedilmedi(`Koridor alanı («${p}»)`) };
      }
      if (!koridorCozulmus.includes(il)) koridorCozulmus.push(il);
    }
  }

  const tdmLimitHam = metinOku(formData.get("tdmGunlukLimit"));
  const tdmLimit = tdmLimitHam ? Number(tdmLimitHam.replace(/\D/g, "")) : 10;
  if (!Number.isFinite(tdmLimit) || tdmLimit < 1 || tdmLimit > 30) {
    return { hata: kaydedilmedi("Günlük DM limiti (1–30)") };
  }

  const minUyeHam = metinOku(formData.get("katilimMinUye"));
  const katilimMinUye = minUyeHam
    ? Number(minUyeHam.replace(/\D/g, ""))
    : 15;
  if (
    !Number.isFinite(katilimMinUye) ||
    katilimMinUye < 1 ||
    katilimMinUye > 5000
  ) {
    return { hata: kaydedilmedi("Min üye (1–5000)") };
  }

  const autoDeployAcik =
    formData.get("autoDeploy") === "1" ||
    formData.getAll("autoDeploy").includes("1");

  function maliyetSayi(
    alan: string,
    varsayilan: number,
    min: number,
    max: number
  ): number | { hata: string } {
    const ham = metinOku(formData.get(alan));
    if (!ham) return varsayilan;
    const n = Number(ham.replace(",", "."));
    if (!Number.isFinite(n) || n < min || n > max) {
      return { hata: kaydedilmedi(`${alan} (${min}–${max})`) };
    }
    return n;
  }

  const { VARSAYILAN_MALIYET } = await import("@/lib/karHesap");
  const yakitLt = maliyetSayi(
    "yakitLt100",
    VARSAYILAN_MALIYET.yakitLt100,
    5,
    80
  );
  if (typeof yakitLt === "object") return yakitLt;
  const motorin = maliyetSayi(
    "motorinTl",
    VARSAYILAN_MALIYET.motorinTl,
    10,
    200
  );
  if (typeof motorin === "object") return motorin;
  const sabitKm = maliyetSayi(
    "sabitTlKm",
    VARSAYILAN_MALIYET.sabitTlKm,
    0,
    50
  );
  if (typeof sabitKm === "object") return sabitKm;
  const hgsKm = maliyetSayi("hgsTlKm", VARSAYILAN_MALIYET.hgsTlKm, 0, 10);
  if (typeof hgsKm === "object") return hgsKm;
  const maliyetTonaj = maliyetSayi(
    "maliyetTonaj",
    VARSAYILAN_MALIYET.tonaj,
    1,
    50
  );
  if (typeof maliyetTonaj === "object") return maliyetTonaj;

  function gunSayi(alan: string, varsayilan: number): number | { hata: string } {
    const ham = metinOku(formData.get(alan));
    if (!ham) return varsayilan;
    const n = Number(ham.replace(/\D/g, ""));
    if (!Number.isFinite(n) || n < 1 || n > 30) {
      return { hata: kaydedilmedi(`${alan} (1–30 gün)`) };
    }
    return Math.round(n);
  }
  const budamaSessiz = gunSayi("budamaSessizGun", 4);
  if (typeof budamaSessiz === "object") return budamaSessiz;
  const budamaSifir = gunSayi("budamaSifirIlanGun", 5);
  if (typeof budamaSifir === "object") return budamaSifir;
  const budamaIsabet = gunSayi("budamaIsabetGun", 7);
  if (typeof budamaIsabet === "object") return budamaIsabet;
  const budamaKoruma = gunSayi("budamaKorumaGun", 4);
  if (typeof budamaKoruma === "object") return budamaKoruma;

  const sayacHam = metinOku(formData.get("sayacBaslangic"));
  let sayacBaslangic = sayacHam;
  if (sayacBaslangic && !/^\d{4}-\d{2}-\d{2}$/.test(sayacBaslangic)) {
    return { hata: kaydedilmedi("sayacBaslangic (YYYY-MM-DD)") };
  }
  if (!sayacBaslangic) {
    const { sayacBaslangicGaranti } = await import("@/lib/ayarlar");
    sayacBaslangic = await sayacBaslangicGaranti();
  }

  const { kesifKelimeleriCozumle } = await import("@/lib/bolgeler");
  const kesifHam = metinOku(formData.get("kesifKoridorKelimeler"));
  const kesifKelimeler = kesifKelimeleriCozumle(kesifHam);
  // Boş bırakılırsa varsayılan listeye dön (DB’de boş = varsayılan)
  const kesifKayit = kesifKelimeler.join("\n");

  // Max tonaj formu: boşsa istiap (maliyetTonaj) kullan
  const efektifMaxTonaj = maxTonaj || maliyetTonaj;

  // Tüm doğrulamalar geçti — tek transaction (hepsi ya hiçbiri)
  const kayitlar: { anahtar: string; deger: string }[] = [
    { anahtar: AYAR_ANAHTARLARI.aiSehir, deger: sehir || "" },
    { anahtar: AYAR_ANAHTARLARI.aiRotalar, deger: rotalar },
    { anahtar: AYAR_ANAHTARLARI.aiMinUcret, deger: String(minUcret ?? 0) },
    { anahtar: AYAR_ANAHTARLARI.aiBolgeler, deger: bolgeler },
    { anahtar: AYAR_ANAHTARLARI.aiAracTipleri, deger: aracTipleri },
    { anahtar: AYAR_ANAHTARLARI.aiMaxTonaj, deger: String(efektifMaxTonaj) },
    { anahtar: AYAR_ANAHTARLARI.aiAnaUs, deger: anaUs || "" },
    {
      anahtar: AYAR_ANAHTARLARI.aiEkIller,
      deger: [...new Set(ekIllerCozulmus)].join(","),
    },
    {
      anahtar: AYAR_ANAHTARLARI.aiKoridorIller,
      deger: koridorCozulmus.join(","),
    },
    {
      anahtar: AYAR_ANAHTARLARI.bildirimTelegram,
      deger: formData.get("bildirimTelegram") === "1" ? "1" : "0",
    },
    {
      anahtar: AYAR_ANAHTARLARI.bildirimPush,
      deger: formData.get("bildirimPush") === "1" ? "1" : "0",
    },
    {
      anahtar: AYAR_ANAHTARLARI.telegramUyeAktif,
      deger: formData.get("telegramUye") === "1" ? "1" : "0",
    },
    {
      anahtar: AYAR_ANAHTARLARI.autoDeploy,
      deger: autoDeployAcik ? "1" : "0",
    },
    { anahtar: AYAR_ANAHTARLARI.waSablonAd, deger: metinOku(formData.get("waAd")) },
    {
      anahtar: AYAR_ANAHTARLARI.waSablonFirma,
      deger: metinOku(formData.get("waFirma")),
    },
    {
      anahtar: AYAR_ANAHTARLARI.waSablonArac,
      deger: metinOku(formData.get("waArac")),
    },
    {
      anahtar: AYAR_ANAHTARLARI.waSablonTonaj,
      deger: metinOku(formData.get("waTonaj")),
    },
    {
      anahtar: AYAR_ANAHTARLARI.waSablonMusaitlik,
      deger: metinOku(formData.get("waMusaitlik")),
    },
    {
      anahtar: AYAR_ANAHTARLARI.waSablonTonTercih,
      deger: metinOku(formData.get("waTonTercih")),
    },
    {
      anahtar: AYAR_ANAHTARLARI.waSablonImza,
      deger: metinOku(formData.get("waImza")),
    },
    {
      anahtar: AYAR_ANAHTARLARI.tdmKaraListe,
      deger: metinOku(formData.get("tdmKaraListe")),
    },
    { anahtar: AYAR_ANAHTARLARI.tdmGunlukLimit, deger: String(tdmLimit) },
    {
      anahtar: AYAR_ANAHTARLARI.telegramKatilimMinUye,
      deger: String(katilimMinUye),
    },
    { anahtar: AYAR_ANAHTARLARI.tdmOtomatik, deger: "0" },
    {
      anahtar: AYAR_ANAHTARLARI.waMesajSablon,
      deger: metinOku(formData.get("waMesajSablon")),
    },
    {
      anahtar: AYAR_ANAHTARLARI.maliyetYakitLt100,
      deger: String(yakitLt),
    },
    {
      anahtar: AYAR_ANAHTARLARI.maliyetMotorinTl,
      deger: String(motorin),
    },
    {
      anahtar: AYAR_ANAHTARLARI.maliyetSabitTlKm,
      deger: String(sabitKm),
    },
    {
      anahtar: AYAR_ANAHTARLARI.maliyetHgsTlKm,
      deger: String(hgsKm),
    },
    {
      anahtar: AYAR_ANAHTARLARI.maliyetTonaj,
      deger: String(maliyetTonaj),
    },
    {
      anahtar: AYAR_ANAHTARLARI.budamaSessizGun,
      deger: String(budamaSessiz),
    },
    {
      anahtar: AYAR_ANAHTARLARI.budamaSifirIlanGun,
      deger: String(budamaSifir),
    },
    {
      anahtar: AYAR_ANAHTARLARI.budamaIsabetGun,
      deger: String(budamaIsabet),
    },
    {
      anahtar: AYAR_ANAHTARLARI.budamaKorumaGun,
      deger: String(budamaKoruma),
    },
    {
      anahtar: AYAR_ANAHTARLARI.sayacBaslangic,
      deger: sayacBaslangic,
    },
    {
      anahtar: AYAR_ANAHTARLARI.kesifKoridorKelimeler,
      deger: kesifKayit,
    },
  ];

  try {
    await anaPrisma.$transaction(
      kayitlar.map((k) =>
        anaPrisma.ayar.upsert({
          where: { anahtar: k.anahtar },
          create: { anahtar: k.anahtar, deger: k.deger },
          update: { deger: k.deger },
        })
      )
    );
  } catch (e) {
    console.error("[aiTercihKaydet] transaction", e);
    return {
      hata:
        "Kayıt sırasında hata oluştu — hiçbir ayar kaydedilmedi. Tekrar dene.",
    };
  }

  revalidatePath("/ayarlar");
  revalidatePath("/ai/yukler");
  return { bilgi: "Tüm tercihler kaydedildi." };
}

export async function adayFirmaAra(
  _oncekiDurum: AiSonuc,
  formData: FormData
): Promise<AiSonuc> {
  await yoneticiIslemi();
  const sehirHam = metinOku(formData.get("sehir"));
  const sehir = ilBul(sehirHam);
  if (!sehir) return { hata: "Geçerli bir şehir gir. Örnek: Ankara" };

  const sektor = metinOku(formData.get("sektor"));

  try {
    const eklenen = await adayFirmalariBul(sehir, sektor || null);
    revalidatePath("/ai/firmalar");
    return {
      bilgi:
        eklenen > 0
          ? `${eklenen} yeni aday firma bulundu.`
          : "Yeni firma bulunamadı; farklı bir sektör veya şehir dene.",
    };
  } catch (hata) {
    return {
      hata: hata instanceof Error ? hata.message : "Firma araması başarısız.",
    };
  }
}

const ADAY_DURUMLARI = ["YENI", "ARANDI", "MUSTERI", "ELENDI"];

export async function adayFirmaDurumGuncelle(
  id: number,
  durum: string
): Promise<void> {
  await yoneticiIslemi();
  if (!ADAY_DURUMLARI.includes(durum)) return;
  await prisma.adayFirma.update({ where: { id }, data: { durum } }).catch(() => null);
  revalidatePath("/ai/firmalar");
}

export async function adayFirmaSil(id: number): Promise<void> {
  await yoneticiIslemi();
  await prisma.adayFirma.delete({ where: { id } }).catch(() => null);
  revalidatePath("/ai/firmalar");
}

/** Aday firmayı gerçek cari listesine taşır. */
export async function adayFirmayiCariyeEkle(id: number): Promise<void> {
  await yoneticiIslemi();
  const aday = await prisma.adayFirma.findUnique({ where: { id } });
  if (!aday) return;

  const temizAd = aday.ad.replace(/\s+/g, " ").trim().slice(0, 120);
  const kucuk = temizAd.toLocaleLowerCase("tr");
  const hepsi = await prisma.firma.findMany({ select: { id: true, ad: true } });
  const mevcut = hepsi.find((f) => f.ad.toLocaleLowerCase("tr") === kucuk);
  if (!mevcut && temizAd) {
    await prisma.firma
      .create({
        data: { ad: temizAd, telefon: aday.telefon },
      })
      .catch(() => null);
  }

  await prisma.adayFirma.update({
    where: { id },
    data: { durum: "MUSTERI" },
  });

  revalidatePath("/ai/firmalar");
  revalidatePath("/firmalar");
}

export async function analiziYenile(): Promise<void> {
  await yoneticiIslemi();
  await gunlukAnaliziUret(false);
  revalidatePath("/ai/analiz");
}

export async function donusTalebiKapat(id: number): Promise<void> {
  await prisma.donusTalebi
    .update({ where: { id }, data: { aktif: false } })
    .catch(() => null);
  revalidatePath("/ai/donus");
  revalidatePath("/");
}

/** Eve döndüm: tüm yolculuk aramaları kapanır, araç konumu ana üs olur. */
export async function eveDondum(): Promise<void> {
  const { aracKonumuYaz } = await import("@/lib/konum");
  const { aiTercihleriOku } = await import("@/lib/ayarlar");
  const tercih = await aiTercihleriOku();
  await prisma.donusTalebi.updateMany({ where: { aktif: true }, data: { aktif: false } });
  await aracKonumuYaz(tercih.anaUs || "Ankara");
  revalidatePath("/");
  revalidatePath("/ai/yukler");
  revalidatePath("/ai/donus");
}

/** "Ne tarafa yük arıyoruz": varış illeri (ilçe de yazılabilir). Dönüş: kaydedilen iller. */
export async function yonleriKaydet(yerler: string[]): Promise<string[]> {
  const { aracYonleriYaz } = await import("@/lib/konum");
  const iller = await aracYonleriYaz(Array.isArray(yerler) ? yerler.map(String).slice(0, 30) : []);
  revalidatePath("/");
  revalidatePath("/ai/yukler");
  return iller;
}

/** Ankara ⇄ İstanbul hat modu: yön konuma göre otomatik (yük ekranı + bildirim). */
export async function hatModuAyarla(acik: boolean): Promise<void> {
  const { aracHatModuYaz } = await import("@/lib/konum");
  await aracHatModuYaz(Boolean(acik));
  revalidatePath("/");
  revalidatePath("/ai/yukler");
}

/** Konum filtresini kaldır: yük ekranı ve bildirimler tüm bölge. */
export async function konumuKaldir(): Promise<void> {
  const { aracKonumuYaz } = await import("@/lib/konum");
  await aracKonumuYaz(null);
  revalidatePath("/");
  revalidatePath("/ai/yukler");
}

/** Ana sayfa "Yolculuğum": yükleme → boşaltma; boşaltma çevresinde yük aranır. */
export async function yolculukBaslatForm(
  _onceki: { hata: string | null; tamam: boolean },
  form: FormData
): Promise<{ hata: string | null; tamam: boolean }> {
  const { ilBul } = await import("@/lib/iller");
  const yukleme = String(form.get("yukleme") || "").trim();
  const bosaltma = String(form.get("bosaltma") || "").trim();
  if (!ilBul(bosaltma)) {
    return { hata: `"${bosaltma || "boş"}" tanınmadı — il ya da ilçe yaz (örn. Düzce, Gebze).`, tamam: false };
  }
  if (!ilBul(yukleme)) {
    return { hata: `"${yukleme || "boş"}" tanınmadı — il ya da ilçe yaz (örn. Ankara, Ostim).`, tamam: false };
  }
  const { yolculukBaslat, donusEslesmeleriniTara } = await import("@/lib/donus");
  // "Yük aldım": önceki yolculuğun araması kapanır, yenisi açılır.
  const kapatId = Number(form.get("kapat"));
  if (Number.isInteger(kapatId) && kapatId > 0) {
    await prisma.donusTalebi.update({ where: { id: kapatId }, data: { aktif: false } }).catch(() => null);
  }
  const id = await yolculukBaslat(yukleme, bosaltma);
  if (!id) return { hata: "Yükleme ve boşaltma aynı il olamaz.", tamam: false };
  const { aracKonumuYaz } = await import("@/lib/konum");
  await aracKonumuYaz(bosaltma);
  revalidatePath("/ai/yukler");
  await donusEslesmeleriniTara().catch(() => null);
  revalidatePath("/");
  revalidatePath("/ai/donus");
  return { hata: null, tamam: true };
}

/**
 * Son 7 günlük ham mesajları yeniden kuyruğa alır (bölge/araç ayarı değişince).
 * AI_KAPALI ise kuyrukta bekler; OpenAI çağrısı yapmaz.
 */
export async function eskiHamMesajlariYenidenIsle(): Promise<AiSonuc> {
  await yoneticiIslemi();
  const sinir = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const sonuc = await prisma.hamMesaj.updateMany({
    where: {
      createdAt: { gte: sinir },
      OR: [{ islendi: true }, { denemeSayisi: { gt: 0 } }],
    },
    data: { islendi: false, denemeSayisi: 0, hata: null },
  });

  const bekleyen = await prisma.hamMesaj.count({ where: { islendi: false } });
  revalidatePath("/ayarlar");
  revalidatePath("/ai/yukler");

  if (sonuc.count === 0) {
    return {
      bilgi: `Yeniden işlenecek ham mesaj yok (son 7 gün). Kuyrukta bekleyen: ${bekleyen}.`,
    };
  }

  return {
    bilgi: `${sonuc.count} ham mesaj yeniden kuyruğa alındı (toplam bekleyen ${bekleyen}). AI açıksa sırayla işlenir; kapalıysa önce test modu veya AI_KAPALI=false.`,
  };
}

/** Eski server action — uzun sürerse sayfa düşer; panel artık API kullanır. */
export async function aiTestOnMesaj(): Promise<AiSonuc> {
  await yoneticiIslemi();
  const sonuc = await aiTestOnMesajCalistir();
  revalidatePath("/ayarlar");
  revalidatePath("/ai/yukler");
  return sonuc;
}

/** Günlük bütçe kesmesini elle aç (limit yarın sıfırlanana kadar dikkat). */
export async function aiButceKesiminiAc(): Promise<AiSonuc> {
  await yoneticiIslemi();
  await butceKesiminiAc();
  revalidatePath("/ayarlar");
  return { bilgi: "Bütçe kesmesi kaldırıldı. Günlük limit hâlâ geçerli." };
}

/** Günlük AI limitini (USD) Ayarlar ekranından değiştir; kesik bütçe limit altındaysa kendiliğinden açılır. */
export async function aiGunlukLimitKaydet(usdYazi: string): Promise<AiSonuc> {
  await yoneticiIslemi();
  const usd = Number(usdYazi.replace(",", ".").replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(usd) || usd < 0.1 || usd > 50) return { hata: "Limit 0,1 ile 50 $ arasında olmalı." };
  await prisma.ayar.upsert({
    where: { anahtar: GUNLUK_LIMIT_ANAHTAR },
    create: { anahtar: GUNLUK_LIMIT_ANAHTAR, deger: String(usd) },
    update: { deger: String(usd) },
  });
  revalidatePath("/ayarlar");
  return { bilgi: `Günlük AI limiti $${usd.toFixed(2)} oldu. Bütçe dolduysa okuma kendiliğinden yeniden başlar.` };
}

/** Ayarlar: susturulan grubu geri aç (bir daha otomatik susturulmaz). */
export async function sessizKaynagiAc(id: number): Promise<void> {
  await yoneticiIslemi();
  const { sessizligiKaldir } = await import("@/lib/kaynaklar/verimsizKaynak");
  await sessizligiKaldir(id);
  revalidatePath("/ayarlar");
}

export type SikayetSonuc = { hata: string | null; tamam: boolean };

/** Üye: ortak ilanı yöneticiye bildir (aynı ilana bir kez). Kendi listesinden de gizlenir. */
export async function ilanSikayetEt(ilanId: number, neden: string, not?: string): Promise<SikayetSonuc> {
  const { aktifBaglam } = await import("@/lib/baglam");
  const { anaPrisma } = await import("@/lib/prismaAna");
  const b = await aktifBaglam();
  if (b.uyeId === null || b.yoneticiGoruyor) return { hata: "Bildirim yalnız üye hesabından yapılır.", tamam: false };
  if (!["YANLIS_NUMARA", "SAHTE", "YANLIS_BILGI", "DIGER"].includes(neden)) return { hata: "Nedeni seç.", tamam: false };
  if (!Number.isInteger(ilanId) || !(await anaPrisma.yukIlani.findUnique({ where: { id: ilanId }, select: { id: true } }))) {
    return { hata: "İlan bulunamadı.", tamam: false };
  }
  await anaPrisma.ilanSikayet.upsert({
    where: { ilanId_uyeId: { ilanId, uyeId: b.uyeId } },
    create: { ilanId, uyeId: b.uyeId, neden, not: not?.trim().slice(0, 300) || null },
    update: {},
  });
  // Bildiren üyenin listesinden düşer (diğer üyelerin durumu değişmez)
  const { uyeIlanDurumYaz } = await import("@/lib/uyeIlan");
  await uyeIlanDurumYaz(ilanId, "ELENDI");
  revalidatePath("/ai/yukler");
  return { hata: null, tamam: true };
}
