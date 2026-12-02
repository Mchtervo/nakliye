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
