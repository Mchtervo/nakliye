/**
 * Disk uyarısı ne zaman gönderilir: her saat aynı mesaj gelmesin.
 * Yeni bir basamağa (eşik, 85, 90, 95) çıkınca hemen; aynı basamakta kalırsa
 * günde bir, %90 ve üstünde 6 saatte bir hatırlatır.
 */
export type DiskUyariDurumu = { basamak: number; an: number };

const SAAT = 3_600_000;

export function diskBasamagi(yuzde: number, esik: number): number {
  const gecilen = [esik, 85, 90, 95].filter((b) => b >= esik && yuzde >= b);
  return gecilen.length ? Math.max(...gecilen) : 0;
}

export function diskDurumOku(ham: string | null): DiskUyariDurumu | null {
  try {
    const d = JSON.parse(ham ?? "") as DiskUyariDurumu;
    return Number.isFinite(d?.basamak) && Number.isFinite(d?.an) ? d : null;
  } catch {
    return null;
  }
}

export function diskUyarisiGonderilsinMi(basamak: number, onceki: DiskUyariDurumu | null, simdi: number): boolean {
  if (basamak === 0) return false;
  if (!onceki || basamak > onceki.basamak) return true;
  // Cron birkaç saniye oynar; yarım saatlik pay bırakılır.
  return simdi - onceki.an >= (basamak >= 90 ? 6 : 24) * SAAT - SAAT / 2;
}
