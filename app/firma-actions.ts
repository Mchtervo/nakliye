"use server";

import { revalidatePath } from "next/cache";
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

function yenile(...canliIdler: number[]) {
  revalidatePath("/");
  revalidatePath("/para");
  revalidatePath("/yukler");
  revalidatePath("/yukler/yeni");
  revalidatePath("/raporlar");
  revalidatePath("/firmalar");
  for (const id of canliIdler) revalidatePath(`/firmalar/${id}`);
}

/** Yeni firma ekleme (Firmalarım sayfasından). */
export async function firmaEkle(_o: FirmaSonuc, f: FormData): Promise<FirmaSonuc> {
  try {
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
    return { hata: null, tamam: true };
  } catch (e) {
    console.error("[firmaEkle]", e);
    return { hata: "Firma eklenemedi. Tekrar dene.", tamam: false };
  }
}

/** Firma adı, telefon ve vergi no düzenleme. */
export async function firmaGuncelle(_o: FirmaSonuc, f: FormData): Promise<FirmaSonuc> {
  try {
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
    return { hata: null, tamam: true };
  } catch (e) {
    console.error("[firmaGuncelle]", e);
    return { hata: "Firma güncellenemedi. Tekrar dene.", tamam: false };
  }
}

/**
 * Bu firmanın seferlerini hedef firmaya taşır ve bu firmayı siler.
 * Sıralı sorgu kullanılır: üye şeması ($extends) her adımda doğru şemaya gider.
 */
export async function firmaBirlestir(
  kaynakId: number,
  hedefId: number,
  detaySayfasi = false
): Promise<{ hata: string | null; tamam: boolean; hedefId?: number }> {
  try {
    if (!Number.isInteger(kaynakId) || !Number.isInteger(hedefId) || kaynakId === hedefId) {
      return { hata: "Geçersiz firma.", tamam: false };
    }
    const [kaynak, hedef] = await Promise.all([
      prisma.firma.findUnique({ where: { id: kaynakId } }),
      prisma.firma.findUnique({ where: { id: hedefId } }),
    ]);
    if (!kaynak || !hedef) return { hata: "Firma bulunamadı.", tamam: false };

    await prisma.yuk.updateMany({ where: { firmaId: kaynakId }, data: { firmaId: hedefId } });
    if ((!hedef.telefon && kaynak.telefon) || (!hedef.vergiNo && kaynak.vergiNo)) {
      await prisma.firma.update({
        where: { id: hedefId },
        data: {
          telefon: hedef.telefon || kaynak.telefon,
          vergiNo: hedef.vergiNo || kaynak.vergiNo,
        },
      });
    }
    await prisma.firma.delete({ where: { id: kaynakId } }).catch(() => null);

    // Detay sayfasında herhangi bir revalidatePath çağrısı Next.js'in silinen /firmalar/[kaynakId]
    // sayfasını yeniden render edip notFound() fırlatmasına yol açar; tüm sayfalar force-dynamic
    // olduğundan detay sayfasında yönlendirmeyi doğrudan router.replace üstlenir.
    if (!detaySayfasi) yenile(hedefId);
    return { hata: null, tamam: true, hedefId };
  } catch (e) {
    console.error("[firmaBirlestir]", e);
    return { hata: "Firmalar birleştirilemedi. Tekrar dene.", tamam: false };
  }
}

/** Hiç seferi olmayan firmayı siler (seferi varsa veri kaybını önlemek için birleştirme ister). */
export async function firmaSil(
  firmaId: number,
  detaySayfasi = false
): Promise<{ hata: string | null; tamam: boolean }> {
  try {
    if (!Number.isInteger(firmaId) || firmaId <= 0) {
      return { hata: "Firma bulunamadı.", tamam: false };
    }
    const firma = await prisma.firma.findUnique({ where: { id: firmaId }, select: { id: true } });
    if (!firma) {
      // Zaten silinmişse sessizce başarılı dön (çift dokunma hataya düşmesin)
      if (!detaySayfasi) yenile();
      return { hata: null, tamam: true };
    }
    const seferSayisi = await prisma.yuk.count({ where: { firmaId } });
    if (seferSayisi > 0) {
      return {
        hata: `Bu firmada ${seferSayisi} sefer kayıtlı. Silmeden önce seferleri başka firmaya aktar.`,
        tamam: false,
      };
    }

    await prisma.firma.deleteMany({ where: { id: firmaId, yukler: { none: {} } } });
    if (!detaySayfasi) yenile();
    return { hata: null, tamam: true };
  } catch (e) {
    console.error("[firmaSil]", e);
    return { hata: "Firma silinemedi. Sayfayı yenileyip tekrar dene.", tamam: false };
  }
}

/** Seçilen boş firmaları (0 sefer) tek sorguda topluca siler; seferi olanlara asla dokunmaz. */
export async function firmaTopluSil(
  ids: number[]
): Promise<{ hata: string | null; silinen: number; atlanan: number }> {
  try {
    const temiz = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))];
    if (temiz.length === 0) {
      return { hata: "Silinecek firma seçilmedi.", silinen: 0, atlanan: 0 };
    }

    const mevcutSayi = await prisma.firma.count({ where: { id: { in: temiz } } });
    const sonuc = await prisma.firma.deleteMany({
      where: { id: { in: temiz }, yukler: { none: {} } },
    });
    const atlanan = Math.max(0, mevcutSayi - sonuc.count);

    if (sonuc.count === 0 && atlanan > 0) {
      return {
        hata: "Seçilen firmalarda kayıtlı sefer var. Önce seferlerini başka firmaya aktar.",
        silinen: 0,
        atlanan,
      };
    }

    yenile();
    return { hata: null, silinen: sonuc.count, atlanan };
  } catch (e) {
    console.error("[firmaTopluSil]", e);
    return { hata: "Firmalar silinemedi. Sayfayı yenileyip tekrar dene.", silinen: 0, atlanan: 0 };
  }
}
