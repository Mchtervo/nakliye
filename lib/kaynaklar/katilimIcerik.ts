/**
 * Otomatik katılımda içerik kararı (cron-katil). Saf fonksiyonlar — test edilebilir.
 *
 * - "uygun":  ≥ ICERIK_MIN_MESAJ metin ve ilan sinyali ≥ ICERIK_MIN_ORAN
 * - "dusuk":  yeterli metin var ama ilan sinyali düşük → katılma, PASIF
 * - "seyrek": 1..(ICERIK_MIN_MESAJ-1) metin → ölü/seyrek grup, katılma (hak harcanmasın)
 * - "gizli":  hiç metin görünmüyor → geçmiş üye olmayana gizli olabilir; katılıp tekrar bak
 */
import { ilanSinyalOrani } from "@/lib/kaynaklar/onFiltre";

export const ICERIK_MIN_ORAN = 0.2;
export const ICERIK_MIN_MESAJ = 10;
/** Bu kadar kez seyrek çıkan ADAY PASIF'e düşer. */
export const SEYREK_PASIF_ESIK = 3;

export type IcerikKarar = "uygun" | "dusuk" | "seyrek" | "gizli";

export function icerikKarari(
  metinler: string[],
  /** Katıldıktan sonraki kontrolde "gizli" ayrımı yok: görünmüyorsa ölüdür. */
  katildiktanSonra = false
): { karar: IcerikKarar; oran: number; adet: number } {
  const dolu = metinler.map((m) => (m || "").trim()).filter(Boolean);
  const adet = dolu.length;
  if (adet === 0 && !katildiktanSonra) return { karar: "gizli", oran: 0, adet };
  if (adet < ICERIK_MIN_MESAJ) return { karar: "seyrek", oran: 0, adet };
  const oran = ilanSinyalOrani(dolu);
  return { karar: oran < ICERIK_MIN_ORAN ? "dusuk" : "uygun", oran, adet };
}

const SEYREK_RE = /İçerik seyrek \((\d+)\/\d+\)/;

/** Önceki sonHata'dan seyrek sayacını okur, bir artırır. */
export function seyrekSayaciArtir(oncekiSonHata: string | null | undefined): number {
  const m = (oncekiSonHata || "").match(SEYREK_RE);
  const onceki = m ? Number(m[1]) : 0;
  return (Number.isFinite(onceki) ? onceki : 0) + 1;
}

export function seyrekSonHata(sayac: number, adet: number): string {
  return `İçerik seyrek (${sayac}/${SEYREK_PASIF_ESIK}) — son 20'de ${adet} metin`;
}
