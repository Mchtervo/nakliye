"use server";

import { revalidatePath } from "next/cache";
import { carkCevirKaydet } from "@/lib/eglence";

/** Prensesin ceza çarkı: sonuç sunucuda seçilip saklanır (ay başına bir kez). */
export async function cezaCarkiCevir(): Promise<{ indeks: number } | { hata: string }> {
  const r = await carkCevirKaydet();
  if ("indeks" in r) revalidatePath("/");
  return r;
}
