import { createHmac, timingSafeEqual } from "node:crypto";
import { secret } from "@/lib/auth";

export function ilanPaylasKod(id: number): string {
  return createHmac("sha256", secret())
    .update(`ilan:${id}`)
    .digest("hex")
    .slice(0, 10);
}

/** Giriş gerektirmeyen doğrudan paylaşım yolu: /ilan/123-a1b2c3d4e5 */
export function ilanPaylasYolu(id: number): string {
  return `/ilan/${id}-${ilanPaylasKod(id)}`;
}

/** URL parametresini doğrular; imza geçerliyse ilan ID'sini, değilse null döndürür. */
export function ilanPaylasCoz(slug: string | null | undefined): number | null {
  if (!slug) return null;
  const m = slug.trim().match(/^(\d+)-([a-f0-9]{10})$/i);
  if (!m) return null;
  const id = Number(m[1]);
  if (!Number.isInteger(id) || id <= 0) return null;
  const beklenen = Buffer.from(ilanPaylasKod(id), "utf8");
  const gelen = Buffer.from(m[2].toLowerCase(), "utf8");
  if (beklenen.length !== gelen.length) return null;
  return timingSafeEqual(beklenen, gelen) ? id : null;
}
