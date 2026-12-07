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

/** "Proje dosyası": patron "şunun için uygulama yapmak istiyorum" der → derin araştırma + tam proje dosyası (~15-30 dk). */
export async function projeDosyasiIste(konu: string): Promise<{ ok: boolean; hata?: string }> {
  const b = await aktifBaglam().catch(() => null);
  if (b?.rol !== "admin") return { ok: false, hata: "Yetki yok." };
  const k = String(konu ?? "").trim().replace(/\s+/g, " ").slice(0, 300);
  if (k.length < 10) return { ok: false, hata: "Biraz daha anlat: ne işi, kim kullanacak, ne istiyorsun?" };
  const { ilhamIstekleri, ilhamIstekYaz } = await import("@/lib/ilham");
  const l = await ilhamIstekleri();
  if (l.filter((x) => x.durum === "bekliyor" && x.tur === "proje").length >= 2) return { ok: false, hata: "Sırada zaten 2 proje var, biraz bekle." };
  l.unshift({ id: Date.now().toString(36), konu: k, tarih: new Date().toISOString(), durum: "bekliyor", tur: "proje" });
  await ilhamIstekYaz(l);
  revalidatePath("/peri");
  return { ok: true };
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

/** Radar maddesine patronun kararı: Yapalım / Bizde var / Gerek yok (aynı tuş tekrar = geri al). */
export async function radarKarar(proje: string, id: string, karar: "yap" | "var" | "gerekyok"): Promise<string | null> {
  const b = await aktifBaglam().catch(() => null);
  if (b?.rol !== "admin") return null;
  if (!/^[a-z0-9-]{2,30}$/.test(proje) || typeof id !== "string" || id.length > 60 || !["yap", "var", "gerekyok"].includes(karar)) return null;
  const { radarAyar, radarKararVer } = await import("@/lib/ilhamRadar");
  if (!radarAyar()[proje]) return null;
  const r = radarKararVer(proje, id, karar);
  revalidatePath("/peri");
  return r;
}

/** Radar "Şimdi tara": alan kuyruğa girer, 5 dk içinde araştırma başlar (~20-40 dk sürer). */
export async function radarTara(proje: string, alan: string): Promise<{ ok: boolean; hata?: string }> {
  const b = await aktifBaglam().catch(() => null);
  if (b?.rol !== "admin") return { ok: false, hata: "Yetki yok." };
  const { radarAyar, radarKuyruk, radarKuyrukYaz } = await import("@/lib/ilhamRadar");
  const p = radarAyar()[proje];
  if (!p || !p.alanlar.some((a) => a.kod === alan)) return { ok: false, hata: "Böyle bir alan yok." };
  const l = radarKuyruk();
  if (l.some((x) => x.proje === proje && x.alan === alan)) return { ok: false, hata: "Bu alan zaten sırada." };
  if (l.length >= 3) return { ok: false, hata: "Sırada zaten 3 tarama var, biraz bekle." };
  radarKuyrukYaz([{ proje, alan, tarih: new Date().toISOString() }, ...l]);
  revalidatePath("/peri");
  return { ok: true };
}
