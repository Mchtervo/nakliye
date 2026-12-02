/**
 * "Bakıldı" işareti: hesabın (yönetici ya da üye — kendi şemasında) açıp baktığı ilanlar.
 * Aynı hesabı kullanan bütün telefonlarda görünür. Son 600 ilan tutulur (ilanlar 4 saatte zaten silinir).
 */
import { prisma } from "@/lib/prisma";

const ANAHTAR = "bakilan_ilanlar";

export async function bakilanIlanlar(): Promise<Set<number>> {
  const a = await prisma.ayar.findUnique({ where: { anahtar: ANAHTAR } }).catch(() => null);
  try {
    const l = JSON.parse(a?.deger || "[]") as unknown;
    return new Set(Array.isArray(l) ? l.filter((x): x is number => typeof x === "number") : []);
  } catch {
    return new Set();
  }
}

export async function ilanBakildiYaz(id: number): Promise<void> {
  const s = await bakilanIlanlar();
  if (s.has(id)) return;
  const deger = JSON.stringify([id, ...s].slice(0, 600));
  await prisma.ayar.upsert({ where: { anahtar: ANAHTAR }, update: { deger }, create: { anahtar: ANAHTAR, deger } });
}
