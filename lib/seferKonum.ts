/**
 * Sefer kaydedilince / düzeltilince: araç artık boşaltma yerinde sayılır.
 * Dönüş araması o yerden açılır, eski aramalar kapanır, listede bekleyen uygun
 * yükler hemen eşleşir (bildirimi 5 dakikalık bildirim turu gönderir).
 */
import { digerYolculuklariKapat, donusEslesmeleriniTara, donusTalebiOlustur } from "@/lib/donus";
import { aracKonumuYaz } from "@/lib/konum";
import { ilBul } from "@/lib/iller";

/** Bu kadar eski tarihli sefer "şu anki yolculuk" sayılmaz (geçmiş sefer sonradan giriliyordur). */
export const GUNCEL_SEFER_MS = 2 * 24 * 60 * 60 * 1000;

export async function seferKonumunuIsle(yukId: number, nereden: string, nereye: string, tarih: Date): Promise<void> {
  const guncel = Date.now() - tarih.getTime() < GUNCEL_SEFER_MS;
  // Eski tarihli sefer aracın bugünkü yerini ve açık aramasını değiştirmez
  if (!guncel) return;
  const talepId = await donusTalebiOlustur(yukId, nereden, nereye).catch(() => null);
  // Şehir içi seferde dönüş araması açılmaz ama araç yine boşaltma ilindedir
  if (talepId) await digerYolculuklariKapat(talepId).catch(() => null);
  if (ilBul(nereye)) await aracKonumuYaz(nereye).catch(() => null);
  if (talepId) await donusEslesmeleriniTara().catch((e) => console.warn("[sefer] eşleşme", e instanceof Error ? e.message : e));
}
