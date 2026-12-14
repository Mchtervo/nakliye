/**
 * Okuyucu daemon'ların (WhatsApp, Telegram) bağlantı nabzı.
 * Daemon dakikada bir yazar; yük ekranı okur. Telegram botu engelli
 * olsa bile kopukluk panelde görünür.
 */
import { prisma } from "@/lib/prisma";

/** "whatsapp:2" gibi hat ekli adlar da olur (ikinci okuyucu numara). */
export type DaemonAdi = "whatsapp" | "telegram" | `whatsapp:${string}`;
export type NabizDurum = "BAGLI" | "KOPTU" | "OTURUM_KAPANDI" | "ESLEME_BEKLIYOR";

/** bas: bu duruma geçilen an (kısa kopmaları uyarıdan ayırmak için) */
export type Nabiz = { durum: NabizDurum; zaman: string; not?: string; bas?: string };
/** WhatsApp bağlantıyı ~50 dk'da bir kesip yeniliyor; okuyucu saniyeler içinde döner. Bundan kısa kopma uyarı değildir. */
const KISA_KOPMA_MS = 15 * 60 * 1000; // 14.12: kısa kopmalarda Telegram susmalı (kullanıcı bıktı)
const durumBaslangici = new Map<DaemonAdi, { durum: NabizDurum; bas: string }>();

/** Bu süredir nabız yoksa daemon ölü sayılır (servis durmuş / çökmüş). */
const OLU_ESIK_MS = 10 * 60 * 1000;

const anahtar = (ad: DaemonAdi) => `daemon_nabiz_${ad}`;

export async function nabizYaz(ad: DaemonAdi, durum: NabizDurum, not?: string): Promise<void> {
  const simdi = new Date().toISOString();
  const onceki = durumBaslangici.get(ad);
  if (!onceki || onceki.durum !== durum) durumBaslangici.set(ad, { durum, bas: simdi });
  const bas = durumBaslangici.get(ad)!.bas;
  const deger = JSON.stringify({ durum, zaman: simdi, bas, ...(not ? { not } : {}) });
  await prisma.ayar
    .upsert({
      where: { anahtar: anahtar(ad) },
      update: { deger },
      create: { anahtar: anahtar(ad), deger },
    })
    .catch(() => null);
}

/** Yük ekranındaki "Yeni kod al": WhatsApp okuyucu uzun eşleme beklemesini keser. */
const WA_YENI_KOD_ANAHTAR = "whatsapp_yeni_kod_istek";

export async function waYeniKodIste(): Promise<void> {
  const deger = String(Date.now());
  await prisma.ayar.upsert({
    where: { anahtar: WA_YENI_KOD_ANAHTAR },
    update: { deger },
    create: { anahtar: WA_YENI_KOD_ANAHTAR, deger },
  });
}

/** `sonra` (ms) anından sonra yeni kod istendi mi? */
export async function waYeniKodIstendiMi(sonra: number): Promise<boolean> {
  const k = await prisma.ayar.findUnique({ where: { anahtar: WA_YENI_KOD_ANAHTAR } }).catch(() => null);
  return Number(k?.deger) > sonra;
}

/** Nabız notundaki eşleme kodu ("Kod: 5QL9ZWPJ — …"). */
export function eslemeKodu(detay: string): string | null {
  return detay.match(/Kod:\s*([A-Z0-9-]{8,9})/)?.[1] ?? null;
}

export type DaemonSorunu = { ad: DaemonAdi; baslik: string; detay: string };

const AD = (ad: DaemonAdi): string =>
  ad === "telegram" ? "Telegram" : ad === "whatsapp" ? "WhatsApp" : `WhatsApp ${ad.split(":")[1] ?? ""}`.trim();

function dakikaOnce(iso: string): number {
  return Math.round((Date.now() - new Date(iso).getTime()) / 60000);
}

/** Sorunlu daemon'lar. Hiç nabız yazmamış (eski sürüm) olan gösterilmez. */
export async function daemonSorunlari(): Promise<DaemonSorunu[]> {
  const satirlar = await prisma.ayar.findMany({
    where: { anahtar: { startsWith: "daemon_nabiz_" } },
  });
  const cikti: DaemonSorunu[] = [];
  for (const s of satirlar) {
    const ad = s.anahtar.replace("daemon_nabiz_", "") as DaemonAdi;
    let n: Nabiz;
    try {
      n = JSON.parse(s.deger) as Nabiz;
    } catch {
      continue;
    }
    const dk = dakikaOnce(n.zaman);
    if (Date.now() - new Date(n.zaman).getTime() > OLU_ESIK_MS) {
      cikti.push({
        ad,
        baslik: `${AD(ad)} okuyucu durmuş`,
        detay: `${dk} dakikadır ses yok. Okuyucu kapanmış olabilir ya da sunucu veritabanına ulaşamıyor.`,
      });
      continue;
    }
    if (n.durum === "BAGLI") continue;
    // Kısa kopma (WhatsApp'ın kendi yenilemesi): okuyucu kendisi bağlanır, uyarı gösterme
    if (n.durum === "KOPTU" && n.bas && Date.now() - new Date(n.bas).getTime() < KISA_KOPMA_MS) continue;
    const baslik =
      n.durum === "ESLEME_BEKLIYOR"
        ? `${AD(ad)} eşleme bekliyor`
        : n.durum === "OTURUM_KAPANDI"
          ? `${AD(ad)} oturumu kapandı`
          : `${AD(ad)} bağlantısı koptu`;
    cikti.push({ ad, baslik, detay: n.not || `${dk} dk önce` });
  }
  return cikti;
}

/** QR ile eşleme: daemon her yeni QR'ı buraya yazar, yük ekranı resim olarak gösterir. */
export const WA_QR_ANAHTAR = "whatsapp_qr";
export async function waQrYaz(qr: string | null): Promise<void> {
  if (!qr) {
    await prisma.ayar.deleteMany({ where: { anahtar: WA_QR_ANAHTAR } }).catch(() => null);
    return;
  }
  const deger = JSON.stringify({ qr, zaman: Date.now() });
  await prisma.ayar
    .upsert({ where: { anahtar: WA_QR_ANAHTAR }, update: { deger }, create: { anahtar: WA_QR_ANAHTAR, deger } })
    .catch(() => null);
}
