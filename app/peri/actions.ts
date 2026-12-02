"use server";

import { revalidatePath } from "next/cache";
import { aktifBaglam } from "@/lib/baglam";
import { ilhamOyla, type IlhamOy } from "@/lib/ilham";

/** İlham fikrine oy (yalnız yönetici; /peri zaten üyeye kapalı). */
export async function fikreOyVer(id: string, oy: IlhamOy): Promise<IlhamOy | null> {
  const b = await aktifBaglam().catch(() => null);
  if (b?.rol !== "admin") return null;
  if (!["begen", "begenme", "yap"].includes(oy) || typeof id !== "string" || id.length > 40) return null;
  const r = await ilhamOyla(id, oy);
  revalidatePath("/peri");
  return r;
}

/** "Peri'ye sor": konu kuyruğa girer, 2 dk içinde özel araştırma başlar. */
export async function periyeSor(konu: string): Promise<{ ok: boolean; hata?: string }> {
  const b = await aktifBaglam().catch(() => null);
  if (b?.rol !== "admin") return { ok: false, hata: "Yetki yok." };
  const k = String(konu ?? "").trim().replace(/\s+/g, " ").slice(0, 200);
  if (k.length < 3) return { ok: false, hata: "Biraz daha açık yaz." };
  const { ilhamIstekleri, ilhamIstekYaz } = await import("@/lib/ilham");
  const l = await ilhamIstekleri();
  if (l.filter((x) => x.durum === "bekliyor").length >= 5) return { ok: false, hata: "Sırada zaten 5 konu var, biraz bekle." };
  l.unshift({ id: Date.now().toString(36), konu: k, tarih: new Date().toISOString(), durum: "bekliyor" });
  await ilhamIstekYaz(l);
  revalidatePath("/peri");
  return { ok: true };
}
