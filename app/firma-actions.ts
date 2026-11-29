"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";

export type FirmaSonuc = {
  hata: string | null;
  tamam: boolean;
  /** Aynı adla başka firma varsa: birleştirme önerilir */
  birlestir?: { id: number; ad: string };
};

function metin(f: FormData, ad: string, uz: number): string {
  return String(f.get(ad) || "").trim().replace(/\s+/g, " ").slice(0, uz);
}

function yenile(...idler: number[]) {
  revalidatePath("/");
  revalidatePath("/para");
  revalidatePath("/yukler");
  revalidatePath("/raporlar");
  revalidatePath("/firmalar");
  for (const id of idler) revalidatePath(`/firmalar/${id}`);
}

/** Yeni firma ekleme (Firmalarım sayfasından). */
export async function firmaEkle(_o: FirmaSonuc, f: FormData): Promise<FirmaSonuc> {
  const ad = metin(f, "ad", 120);
  if (!ad) return { hata: "Firma adı boş olamaz.", tamam: false };
  const telefon = metin(f, "telefon", 30) || null;
  const vergiNo = metin(f, "vergiNo", 20) || null;

  const adKucuk = ad.toLocaleLowerCase("tr");
  const mevcutlar = await prisma.firma.findMany({ select: { id: true, ad: true } });
  const ayni = mevcutlar.find((m) => m.ad.toLocaleLowerCase("tr") === adKucuk);
  if (ayni) {
    return { hata: `"${ayni.ad}" adlı firma zaten kayıtlı.`, tamam: false };
  }

  const yeni = await prisma.firma.create({ data: { ad, telefon, vergiNo } });
  yenile(yeni.id);
  revalidatePath("/", "layout");
  return { hata: null, tamam: true };
}

/** Firma adı, telefon ve vergi no düzenleme. */
export async function firmaGuncelle(_o: FirmaSonuc, f: FormData): Promise<FirmaSonuc> {
  const id = Number(f.get("firmaId"));
  if (!Number.isInteger(id) || id <= 0) return { hata: "Firma bulunamadı.", tamam: false };
  const ad = metin(f, "ad", 120);
  if (!ad) return { hata: "Firma adı boş olamaz.", tamam: false };
  // Kısa formda (sefer ekranı, cari liste) yalnız ad gelir: telefon / vergi no'ya dokunulmaz
  const ekBilgi = f.has("telefon")
    ? { telefon: metin(f, "telefon", 30) || null, vergiNo: metin(f, "vergiNo", 20) || null }
    : {};

  const firma = await prisma.firma.findUnique({ where: { id } });
  if (!firma) return { hata: "Firma bulunamadı.", tamam: false };

  // Büyük/küçük harf farkıyla aynı ad da "aynı firma" sayılır
  const adKucuk = ad.toLocaleLowerCase("tr");
  const digerleri = await prisma.firma.findMany({ where: { id: { not: id } }, select: { id: true, ad: true } });
  const ayni = digerleri.find((d) => d.ad.toLocaleLowerCase("tr") === adKucuk);
  if (ayni) {
    return { hata: `"${ayni.ad}" adlı firma zaten var.`, tamam: false, birlestir: ayni };
  }

  await prisma.firma.update({ where: { id }, data: { ad, ...ekBilgi } });
  yenile(id);
  // Sefer formundaki firma listesi de yeni adı göstersin
  revalidatePath("/", "layout");
  return { hata: null, tamam: true };
}

/** Bu firmanın seferlerini hedef firmaya taşır ve bu firmayı siler. */
export async function firmaBirlestir(
  kaynakId: number,
  hedefId: number,
  yonlendir = true
): Promise<{ hata: string | null; tamam: boolean; hedefId?: number }> {
  if (!Number.isInteger(kaynakId) || !Number.isInteger(hedefId) || kaynakId === hedefId) {
    return { hata: "Geçersiz firma.", tamam: false };
  }
  const [kaynak, hedef] = await Promise.all([
    prisma.firma.findUnique({ where: { id: kaynakId } }),
    prisma.firma.findUnique({ where: { id: hedefId } }),
  ]);
  if (!kaynak || !hedef) return { hata: "Firma bulunamadı.", tamam: false };

  await prisma.$transaction([
    prisma.yuk.updateMany({ where: { firmaId: kaynakId }, data: { firmaId: hedefId } }),
    prisma.firma.update({
      where: { id: hedefId },
      data: { telefon: hedef.telefon || kaynak.telefon, vergiNo: hedef.vergiNo || kaynak.vergiNo },
    }),
    prisma.firma.delete({ where: { id: kaynakId } }),
  ]);
  yenile(kaynakId, hedefId);
  revalidatePath("/", "layout");
  if (yonlendir) redirect(`/firmalar/${hedefId}`);
  return { hata: null, tamam: true, hedefId };
}

/** Hiç seferi olmayan firmayı siler (seferi varsa veri kaybını önlemek için birleştirme ister). */
export async function firmaSil(
  firmaId: number,
  yonlendir = false
): Promise<{ hata: string | null; tamam: boolean }> {
  if (!Number.isInteger(firmaId) || firmaId <= 0) {
    return { hata: "Firma bulunamadı.", tamam: false };
  }
  const firma = await prisma.firma.findUnique({
    where: { id: firmaId },
    include: { _count: { select: { yukler: true } } },
  });
  if (!firma) return { hata: "Firma bulunamadı.", tamam: false };
  if (firma._count.yukler > 0) {
    return {
      hata: `Bu firmada ${firma._count.yukler} sefer kayıtlı. Silmeden önce seferleri başka firmaya aktar.`,
      tamam: false,
    };
  }

  await prisma.firma.delete({ where: { id: firmaId } });
  yenile(firmaId);
  revalidatePath("/", "layout");
  if (yonlendir) redirect("/firmalar");
  return { hata: null, tamam: true };
}

/** Seçilen boş firmaları (0 sefer) topluca siler; seferi olanlara asla dokunmaz. */
export async function firmaTopluSil(
  ids: number[]
): Promise<{ hata: string | null; silinen: number; atlanan: number }> {
  const temiz = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))];
  if (temiz.length === 0) {
    return { hata: "Silinecek firma seçilmedi.", silinen: 0, atlanan: 0 };
  }

  const firmalar = await prisma.firma.findMany({
    where: { id: { in: temiz } },
    select: { id: true, _count: { select: { yukler: true } } },
  });
  const silinecek = firmalar.filter((f) => f._count.yukler === 0).map((f) => f.id);
  const atlanan = firmalar.length - silinecek.length;
  if (silinecek.length === 0) {
    return {
      hata: "Seçilen firmalarda kayıtlı sefer var. Önce seferlerini başka firmaya aktar.",
      silinen: 0,
      atlanan,
    };
  }

  await prisma.firma.deleteMany({ where: { id: { in: silinecek } } });
  yenile(...silinecek);
  revalidatePath("/", "layout");
  return { hata: null, silinen: silinecek.length, atlanan };
}
