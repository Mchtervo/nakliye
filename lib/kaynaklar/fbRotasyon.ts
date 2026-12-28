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

/** Grup sayfasında en az / olağan / en fazla kaydırma adımı. */
export const KAYDIRMA_EN_AZ = 3;
export const KAYDIRMA_OLAGAN = 5;
export const KAYDIRMA_EN_FAZLA = 12;
/** Bu kadar eski/görülmüş kart çıktıysa akışın yeni kısmı bitmiştir (üstteki sabit gönderiler yanıltmasın diye 6). */
export const ESKI_KART_YETER = 6;

/**
 * Grup akışında bir adım daha kaydırılsın mı?
 *
 * 28.12 ölçümü (5 gün, ~1500 okuma): okumaların yarıdan fazlasında kartların çoğu zaten görülmüştü (boşuna
 * kaydırma); ~%14'ünde ise bütün kartlar yeniydi, 5 adımda durulduğu için alttaki taze yükler kaçıyordu.
 * Eskiye gelince erken durulur, yeni akıyorsa devam edilir: turdaki toplam hareket artmaz (FB ban kuralı).
 */
export function fbDevamKaydirilsinMi(d: {
  /** Şimdiye kadar okunan adım sayısı */
  adim: number;
  toplamKart: number;
  /** 4 saatten eski ya da önceki turda görülmüş kart sayısı */
  eskiKart: number;
  /** Son adımda ilk kez çıkan yeni (eski olmayan) kart sayısı */
  sonAdimYeni: number;
}): boolean {
  if (d.adim < KAYDIRMA_EN_AZ) return true;
  if (d.eskiKart >= ESKI_KART_YETER) return false;
  if (d.adim < KAYDIRMA_OLAGAN) return true;
  if (d.adim >= KAYDIRMA_EN_FAZLA) return false;
  return d.toplamKart >= 10 && d.eskiKart <= 2 && d.sonAdimYeni > 0;
}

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
