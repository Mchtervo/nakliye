/**
 * Facebook grup rotasyonu: grubun katmanı ve hedef okuma aralığı (saf mantık, test edilebilir).
 *
 * 13.12 ölçümü: ~92 aktif grup, saatte ~20 grup okuma kapasitesi → her grup ortalama 4-4,5 saatte bir
 * okunuyordu; hedeflenen 45/90/180 dk tutmuyordu. Son 7 günde hiç yük çıkarmamış NORMAL gruplar
 * artık günde ~2 kez okunur (12 saat), boşalan kapasite ALTIN/YENİ gruplara kalır.
 * Turda okunan grup sayısı DEĞİŞMEZ (FB ban kuralı); yalnız sıra değişir.
 */
export type FbKatman = "ALTIN" | "YENI" | "NORMAL";

export const MIN_TEKRAR_MS = 35 * 60 * 1000;
export const ALTIN_ARALIK_MS = 45 * 60 * 1000;
export const YENI_ARALIK_MS = 90 * 60 * 1000;
export const NORMAL_ARALIK_MS = 180 * 60 * 1000;
/** Son 7 günde verimi 0 olan NORMAL grup: günde ~2 okuma. */
export const VERIMSIZ_ARALIK_MS = 12 * 60 * 60 * 1000;

export function fbKatmanHedefi(
  k: {
    bulunanAdet: number;
    sonTarama: Date | null;
    createdAt: Date;
    hasatKaynak: string | null;
  },
  son7: number,
  hat: number,
  simdiMs: number
): { katman: FbKatman; hedefMs: number } {
  // Ankara–İstanbul hattı ilanını çok paylaşan grup: en sık okunan katmana
  if (hat >= 2 || son7 >= 2 || k.bulunanAdet >= 5) return { katman: "ALTIN", hedefMs: ALTIN_ARALIK_MS };
  if (
    !k.sonTarama ||
    simdiMs - k.createdAt.getTime() < 3 * 24 * 3600e3 ||
    k.hasatKaynak === "FB keşif (herkese açık)"
  ) {
    return { katman: "YENI", hedefMs: YENI_ARALIK_MS };
  }
  if (son7 === 0 && hat === 0) return { katman: "NORMAL", hedefMs: VERIMSIZ_ARALIK_MS };
  return { katman: "NORMAL", hedefMs: NORMAL_ARALIK_MS };
}
