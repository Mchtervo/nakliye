/**
 * Facebook grup rotasyonu: grubun katmanı ve hedef okuma aralığı (saf mantık, test edilebilir).
 *
 * 29.12 ölçümü (147 grup, turda 10 grup): eski kuralda grupların çoğu "ALTIN 45 dk" sayılıyordu, 45 dk zaten
 * tutmadığı için sıra düz dönüyordu; haftada 20+ yük veren grup da 2 yük veren de günde ~3 kez okunuyordu.
 * 4 saatten eski gönderi alınmadığı için 5-6 saatte bir okunan dolu grupta aradaki yükler kaçıyordu.
 * Artık hedef aralık grubun son 7 gündeki yüküne göre. Turda okunan grup sayısı DEĞİŞMEZ (FB ban kuralı);
 * yalnız sıra değişir. Kayıtlarla canlandırma: aynı okuma sayısıyla en iyi ihtimalle ~%15 fazla Facebook yükü.
 */
export type FbKatman = "ALTIN" | "YENI" | "NORMAL";

const SAAT_MS = 60 * 60 * 1000;
export const MIN_TEKRAR_MS = 35 * 60 * 1000;
export const YENI_ARALIK_MS = 90 * 60 * 1000;
/** Bu kadar okunana kadar grup "yeni" sayılır (aday olarak eskiden kaydedilip yeni girilmiş olabilir). */
export const YENI_OKUMA_SAYISI = 6;
/** Son 7 günün puanı (yük + yarım puan hat mesajı) → hedef okuma aralığı. Puan yüksekten düşüğe. */
export const VERIM_ARALIKLARI: ReadonlyArray<{ enAz: number; katman: FbKatman; hedefMs: number }> = [
  { enAz: 20, katman: "ALTIN", hedefMs: 3.5 * SAAT_MS },
  { enAz: 10, katman: "ALTIN", hedefMs: 4 * SAAT_MS },
  { enAz: 5, katman: "ALTIN", hedefMs: 4.5 * SAAT_MS },
  { enAz: 2, katman: "NORMAL", hedefMs: 7 * SAAT_MS },
  { enAz: 1, katman: "NORMAL", hedefMs: 14 * SAAT_MS },
];
/** Son 7 günde yük vermeyen grup: günde ~1 okuma (tamamen bırakılmaz, canlanırsa sırası kendiliğinden yükselir). */
export const VERIMSIZ_ARALIK_MS = 24 * SAAT_MS;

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
    sonTarama: Date | null;
    createdAt: Date;
    /** Facebook gruplarında okuma sayacı olarak kullanılır */
    sonMesajId: number | null;
  },
  son7: number,
  hat: number,
  simdiMs: number
): { katman: FbKatman; hedefMs: number } {
  // Ankara–İstanbul hattı ilanını çok paylaşan grup öne geçer
  const puan = son7 + hat * 0.5;
  const verim = VERIM_ARALIKLARI.find((v) => puan >= v.enAz);
  if (verim?.katman === "ALTIN") return { katman: "ALTIN", hedefMs: verim.hedefMs };
  const yeniMi =
    !k.sonTarama ||
    (k.sonMesajId ?? 0) < YENI_OKUMA_SAYISI ||
    simdiMs - k.createdAt.getTime() < 3 * 24 * SAAT_MS;
  if (yeniMi) return { katman: "YENI", hedefMs: YENI_ARALIK_MS };
  return verim ? { katman: verim.katman, hedefMs: verim.hedefMs } : { katman: "NORMAL", hedefMs: VERIMSIZ_ARALIK_MS };
}
