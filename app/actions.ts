"use server";

import { prisma } from "@/lib/prisma";
import { aktifArac, formdakiAracId } from "@/lib/aktifArac";
import { kdvHesapla, seferKdvOrani, tlKurusaCevir, tlYaz } from "@/lib/para";
import { GIDER_KATEGORILERI } from "@/lib/sabitler";
import { fisKaydet, fisSil } from "@/lib/fis";
import { digerYolculuklariKapat, donusTalebiOlustur } from "@/lib/donus";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export type FormSonuc = { hata: string } | null;

function tarihOku(deger: FormDataEntryValue | null): Date | null {
  if (typeof deger !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(deger)) {
    return null;
  }
  const t = new Date(deger + "T00:00:00");
  return Number.isNaN(t.getTime()) ? null : t;
}

function metinOku(deger: FormDataEntryValue | null): string {
  return typeof deger === "string" ? deger.trim() : "";
}

/** Formdaki müşteri telefonu: boşsa null (dokunma), geçersizse hata. */
function telefonOku(ham: string): { telefon: string | null } | { hata: string } {
  if (!ham) return { telefon: null };
  const rakam = ham.replace(/\D/g, "");
  if (rakam.length < 10 || rakam.length > 13) return { hata: "Telefon numarası eksik ya da hatalı (örnek: 0532 123 45 67)." };
  return { telefon: ham.replace(/[^\d+ ]/g, "").trim().slice(0, 20) };
}

async function firmaBulVeyaOlustur(
  firmaIdHam: string,
  yeniFirmaAdiHam: string,
  /** Sefer formunda yazılan müşteri telefonu: firmaya kaydedilir (boşsa mevcut numara kalır) */
  telefon: string | null = null
): Promise<{ id: number } | { hata: string }> {
  if (firmaIdHam === "yeni") {
    const yeniFirmaAdi = yeniFirmaAdiHam.replace(/\s+/g, " ").trim().slice(0, 120);
    if (!yeniFirmaAdi) return { hata: "Yeni firma adı boş olamaz." };
    const kucuk = yeniFirmaAdi.toLocaleLowerCase("tr");
    const hepsi = await prisma.firma.findMany({ select: { id: true, ad: true, telefon: true } });
    const mevcut = hepsi.find((f) => f.ad.toLocaleLowerCase("tr") === kucuk);
    if (mevcut) {
      if (telefon && telefon !== mevcut.telefon) await prisma.firma.update({ where: { id: mevcut.id }, data: { telefon } });
      return { id: mevcut.id };
    }
    try {
      const firma = await prisma.firma.create({ data: { ad: yeniFirmaAdi, telefon } });
      return { id: firma.id };
    } catch {
      const yarisan = await prisma.firma.findUnique({ where: { ad: yeniFirmaAdi }, select: { id: true } });
      if (yarisan) return { id: yarisan.id };
      return { hata: "Firma kaydedilemedi, tekrar dene." };
    }
  }
  const id = Number(firmaIdHam);
  if (!Number.isInteger(id) || id <= 0) return { hata: "Lütfen bir firma seçin." };
  const firma = await prisma.firma.findUnique({ where: { id } });
  if (!firma) return { hata: "Seçilen firma bulunamadı." };
  if (telefon && telefon !== firma.telefon) await prisma.firma.update({ where: { id }, data: { telefon } });
  return { id: firma.id };
}

export async function yukEkle(
  _oncekiDurum: FormSonuc,
  formData: FormData
): Promise<FormSonuc> {
  const tarih = tarihOku(formData.get("tarih"));
  if (!tarih) return { hata: "Geçerli bir tarih seçin." };

  const nereden = metinOku(formData.get("nereden"));
  const nereye = metinOku(formData.get("nereye"));
  if (!nereden || !nereye) return { hata: "Nereden ve nereye alanları boş olamaz." };

  const tutarKurus = tlKurusaCevir(metinOku(formData.get("tutar")));
  if (tutarKurus === null || tutarKurus <= 0) {
    return { hata: "Geçerli bir tutar girin (örnek: 12.000 veya 12.000,50)." };
  }

  const kdvli = formData.get("kdvli") === "1";
  const kdvDahilMi = formData.get("kdvDahilMi") === "1";

  const telSonuc = telefonOku(metinOku(formData.get("firmaTelefon")));
  if ("hata" in telSonuc) return telSonuc;
  const firmaSonuc = await firmaBulVeyaOlustur(
    metinOku(formData.get("firmaId")),
    metinOku(formData.get("yeniFirmaAdi")),
    telSonuc.telefon
  );
  if ("hata" in firmaSonuc) return firmaSonuc;

  const odendiMi = formData.get("odendiMi") === "1";

  // Birden fazla tır seçildiyse: her tıra ayrı sefer, toplam navlun eşit bölünür
  const hamIdler = [...new Set(formData.getAll("aracId").map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0))];
  let aracIdler: (number | null)[] = [];
  if (hamIdler.length > 1) {
    const var_ = await prisma.arac.findMany({ where: { id: { in: hamIdler } }, select: { id: true } });
    const gecerli = new Set(var_.map((a) => a.id));
    aracIdler = hamIdler.filter((id) => gecerli.has(id));
  }
  if (aracIdler.length < 2) {
    aracIdler = [await formdakiAracId(hamIdler.length ? String(hamIdler[0]) : formData.get("aracId"), async () => (await aktifArac())?.id ?? null)];
  }
  const adet = aracIdler.length;
  const pay = Math.floor(tutarKurus / adet);
  const artan = tutarKurus - pay * adet; // kuruş artığı ilk tırlara 1'er
  // Sefer KDV kuralı: 10.000 TL üstü %16, altı %20 — toplam navluna göre (tek fatura)
  const oran = seferKdvOrani(tutarKurus);
  const parcalar = aracIdler.map((aracId, i) => ({ aracId, ...kdvHesapla(pay + (i < artan ? 1 : 0), kdvli, kdvDahilMi, oran) }));
  const { toplamTutar } = parcalar[0];
  const aracId = parcalar[0].aracId;
  const genelToplam = parcalar.reduce((t, p) => t + p.toplamTutar, 0);

  // Çift dokunma: aynı sefer az önce kaydedildiyse ikinci kez yazılmaz
  const ayni = await prisma.yuk.findFirst({
    where: { firmaId: firmaSonuc.id, nereden, nereye, toplamTutar, tarih, createdAt: { gte: new Date(Date.now() - 20_000) } },
    select: { id: true },
  });
  if (ayni) redirect("/yukler");

  const km = kmOku(formData.get("km"));
  const aciklama = metinOku(formData.get("aciklama")) || null;
  let yeniYuk: { id: number };
  // Üye şemasında ($extends) dizi $transaction ayrı bağlantılara dağılır, bütünlük sağlamaz:
  // sırayla yaz, biri hata verirse o ana kadar yazılanları geri sil (ya hep ya hiç).
  const olusan: { id: number }[] = [];
  try {
    for (const { aracId, netTutar, kdvTutar, toplamTutar } of parcalar) {
      const y = await prisma.yuk.create({
    data: {
      tarih,
      firmaId: firmaSonuc.id,
      nereden,
      nereye,
      aciklama,
      kdvli,
      kdvDahilMi,
      netTutar,
      kdvTutar,
      toplamTutar,
      km,
      aracId,
      odemeDurumu: odendiMi ? "ODENDI" : "BEKLIYOR",
      odemeler: odendiMi
        ? { create: { tarih, tutar: toplamTutar, not: "Kayıt sırasında ödendi" } }
        : undefined,
    },
    select: { id: true },
      });
      olusan.push(y);
    }
    yeniYuk = olusan[0];
  } catch (e) {
    console.error("[yukEkle]", e);
    if (olusan.length) {
      const ids = olusan.map((y) => y.id);
      await prisma.odeme.deleteMany({ where: { yukId: { in: ids } } }).catch(() => null);
      await prisma.yuk.deleteMany({ where: { id: { in: ids } } }).catch(() => null);
    }
    return { hata: "Sefer kaydedilemedi, bağlantı yavaş olabilir. Birkaç saniye sonra tekrar dene." };
  }

  // Aynı hesabı kullanan diğer telefonlara "Yeni sefer" (kaydı giren cihaz hariç)
  try {
    const { yeniSeferBildir } = await import("@/lib/bildirim/sefer");
    const firma = await prisma.firma.findUnique({ where: { id: firmaSonuc.id }, select: { ad: true } });
    await yeniSeferBildir({
      nereden,
      nereye,
      firma: firma?.ad ?? "",
      toplamTutar: genelToplam,
      aracId,
      cihaz: metinOku(formData.get("cihaz")) || null,
    });
  } catch (e) {
    console.warn("[yukEkle] bildirim", e instanceof Error ? e.message : e);
  }

  // Boş dönmemek için ters yönde dönüş yükü araması açılır.
  const talepId = await donusTalebiOlustur(yeniYuk.id, nereden, nereye).catch(() => null);
  // Bugün/dün tarihli sefer = şu anki yolculuk: araç boşaltma yerinde,
  // bildirimler oradan (+60 km) gelsin; eski aramalar kapansın.
  // Şehir içi seferde dönüş araması açılmaz ama araç yine boşaltma ilinde: konum her durumda güncellenir
  // ("tüm bölge" seçili kalmışsa da) — bildirimler yalnız bulunulan il + 60 km'den gelsin.
  if (Date.now() - tarih.getTime() < 2 * 24 * 60 * 60 * 1000) {
    const { aracKonumuYaz } = await import("@/lib/konum");
    const { ilBul } = await import("@/lib/iller");
    if (talepId) await digerYolculuklariKapat(talepId).catch(() => null);
    if (ilBul(nereye)) await aracKonumuYaz(nereye).catch(() => null);
    revalidatePath("/ai/yukler");
  }

  revalidatePath("/");
  revalidatePath("/yukler");
  revalidatePath("/firmalar");
  revalidatePath("/raporlar");
  revalidatePath("/ai/donus");
  redirect("/yukler");
}

export async function yukGuncelle(
  _oncekiDurum: FormSonuc,
  formData: FormData
): Promise<FormSonuc> {
  const id = Number(metinOku(formData.get("yukId")));
  if (!Number.isInteger(id) || id <= 0) return { hata: "Geçersiz yük." };

  const mevcut = await prisma.yuk.findUnique({
    where: { id },
    include: { odemeler: true },
  });
  if (!mevcut) return { hata: "Yük bulunamadı." };

  const tarih = tarihOku(formData.get("tarih"));
  if (!tarih) return { hata: "Geçerli bir tarih seçin." };

  const nereden = metinOku(formData.get("nereden"));
  const nereye = metinOku(formData.get("nereye"));
  if (!nereden || !nereye) return { hata: "Nereden ve nereye alanları boş olamaz." };

  const tutarKurus = tlKurusaCevir(metinOku(formData.get("tutar")));
  if (tutarKurus === null || tutarKurus <= 0) {
    return { hata: "Geçerli bir tutar girin (örnek: 12.000 veya 12.000,50)." };
  }

  const kdvli = formData.get("kdvli") === "1";
  const kdvDahilMi = formData.get("kdvDahilMi") === "1";

  const telSonuc = telefonOku(metinOku(formData.get("firmaTelefon")));
  if ("hata" in telSonuc) return telSonuc;
  const firmaSonuc = await firmaBulVeyaOlustur(
    metinOku(formData.get("firmaId")),
    metinOku(formData.get("yeniFirmaAdi")),
    telSonuc.telefon
  );
  if ("hata" in firmaSonuc) return firmaSonuc;

  // Tutar ve KDV seçimi değişmediyse eski hesap korunur (kural değişikliği eski seferi bozmasın)
  const eskiGirilen = mevcut.kdvli && !mevcut.kdvDahilMi ? mevcut.netTutar : mevcut.toplamTutar;
  const ayniTutar = eskiGirilen === tutarKurus && mevcut.kdvli === kdvli && (!kdvli || mevcut.kdvDahilMi === kdvDahilMi);
  const { netTutar, kdvTutar, toplamTutar } = ayniTutar
    ? { netTutar: mevcut.netTutar, kdvTutar: mevcut.kdvTutar, toplamTutar: mevcut.toplamTutar }
    : kdvHesapla(tutarKurus, kdvli, kdvDahilMi, seferKdvOrani(tutarKurus));
  const odenen = mevcut.odemeler.reduce((t, o) => t + o.tutar, 0);
  let odemeDurumu: string;
  if (odenen <= 0) odemeDurumu = "BEKLIYOR";
  else if (odenen >= toplamTutar) odemeDurumu = "ODENDI";
  else odemeDurumu = "KISMI";

  await prisma.yuk.update({
    where: { id },
    data: {
      tarih,
      firmaId: firmaSonuc.id,
      nereden,
      nereye,
      aciklama: metinOku(formData.get("aciklama")) || null,
      kdvli,
      kdvDahilMi,
      netTutar,
      kdvTutar,
      toplamTutar,
      odemeDurumu,
      km: kmOku(formData.get("km")),
      aracId: await formdakiAracId(formData.get("aracId"), async () => mevcut.aracId),
    },
  });

  revalidatePath("/");
  revalidatePath("/yukler");
  revalidatePath("/firmalar");
  revalidatePath(`/firmalar/${firmaSonuc.id}`);
  revalidatePath(`/firmalar/${mevcut.firmaId}`);
  revalidatePath("/raporlar");
  redirect("/yukler");
}

export async function yukSil(id: number): Promise<void> {
  const yuk = await prisma.yuk.findUnique({ where: { id } });
  if (!yuk) return;
  await prisma.yuk.delete({ where: { id } });
  revalidatePath("/");
  revalidatePath("/yukler");
  revalidatePath("/firmalar");
  revalidatePath(`/firmalar/${yuk.firmaId}`);
  revalidatePath("/raporlar");
}

/** Yükün kalan tutarının tamamını ödenmiş olarak işaretler. */
export async function yukOdendiIsaretle(id: number): Promise<void> {
  const yuk = await prisma.yuk.findUnique({
    where: { id },
    include: { odemeler: true },
  });
  if (!yuk) return;
  const odenen = yuk.odemeler.reduce((t, o) => t + o.tutar, 0);
  const kalan = yuk.toplamTutar - odenen;
  if (kalan > 0) {
    await prisma.odeme.create({
      data: { yukId: id, tarih: new Date(), tutar: kalan },
    });
  }
  await prisma.yuk.update({ where: { id }, data: { odemeDurumu: "ODENDI" } });
  revalidatePath("/");
  revalidatePath("/yukler");
  revalidatePath("/firmalar");
  revalidatePath(`/firmalar/${yuk.firmaId}`);
  revalidatePath("/raporlar");
}

/** Yüke kısmi (veya kalan) ödeme ekler. */
export async function yukOdemeEkle(
  _oncekiDurum: FormSonuc,
  formData: FormData
): Promise<FormSonuc> {
  const yukId = Number(metinOku(formData.get("yukId")));
  if (!Number.isInteger(yukId) || yukId <= 0) return { hata: "Geçersiz yük." };

  const tarih = tarihOku(formData.get("tarih")) || new Date();
  const tutarKurus = tlKurusaCevir(metinOku(formData.get("tutar")));
  if (tutarKurus === null || tutarKurus <= 0) {
    return { hata: "Geçerli bir ödeme tutarı girin." };
  }

  const yuk = await prisma.yuk.findUnique({
    where: { id: yukId },
    include: { odemeler: true },
  });
  if (!yuk) return { hata: "Yük bulunamadı." };

  const odenen = yuk.odemeler.reduce((t, o) => t + o.tutar, 0);
  const kalan = yuk.toplamTutar - odenen;
  if (kalan <= 0) return { hata: "Bu yükün ödemesi zaten tamamlanmış." };
  if (tutarKurus > kalan) {
    return {
      hata: `Kalan alacak ${tlYaz(kalan)}. Daha fazla giremezsin.`,
    };
  }

  await prisma.odeme.create({
    data: {
      yukId,
      tarih,
      tutar: tutarKurus,
      not: metinOku(formData.get("not")) || null,
    },
  });

  const yeniOdenen = odenen + tutarKurus;
  const durum =
    yeniOdenen >= yuk.toplamTutar ? "ODENDI" : yeniOdenen > 0 ? "KISMI" : "BEKLIYOR";

  await prisma.yuk.update({ where: { id: yukId }, data: { odemeDurumu: durum } });

  revalidatePath("/");
  revalidatePath("/yukler");
  revalidatePath("/firmalar");
  revalidatePath(`/firmalar/${yuk.firmaId}`);
  revalidatePath("/raporlar");
  return null;
}

/** Gider formu: peşin mi veresiye mi; veresiyede yer (istasyon) zorunlu. */
function odemeOku(formData: FormData): { odeme: string; veresiyeYer: string | null } | { hata: string } {
  if (formData.get("odeme") !== "VERESIYE") return { odeme: "PESIN", veresiyeYer: null };
  const yer = metinOku(formData.get("veresiyeYer")).replace(/\s+/g, " ");
  if (!yer) return { hata: "Veresiye nereden alındı? İstasyon / dükkân adını yaz." };
  return { odeme: "VERESIYE", veresiyeYer: yer.slice(0, 80) };
}

export async function giderEkle(
  _oncekiDurum: FormSonuc,
  formData: FormData
): Promise<FormSonuc> {
  const tarih = tarihOku(formData.get("tarih"));
  if (!tarih) return { hata: "Geçerli bir tarih seçin." };

  const kategori = metinOku(formData.get("kategori"));
  if (!GIDER_KATEGORILERI.some((k) => k.kod === kategori)) {
    return { hata: "Geçerli bir kategori seçin." };
  }

  const tutarKurus = tlKurusaCevir(metinOku(formData.get("tutar")));
  if (tutarKurus === null || tutarKurus <= 0) {
    return { hata: "Geçerli bir tutar girin (örnek: 4.500 veya 4.500,75)." };
  }

  const kdvli = formData.get("kdvli") === "1";
  const kdvDahilMi = formData.get("kdvDahilMi") === "1";
  const { netTutar, kdvTutar, toplamTutar } = kdvHesapla(tutarKurus, kdvli, kdvDahilMi);

  const odemeBilgi = odemeOku(formData);
  if ("hata" in odemeBilgi) return odemeBilgi;

  const litreHam = metinOku(formData.get("litre"));
  const litre = litreHam ? Number(litreHam.replace(",", ".")) : null;
  if (litre !== null && (!Number.isFinite(litre) || litre <= 0)) {
    return { hata: "Litre değeri geçersiz." };
  }

  const kmHam = metinOku(formData.get("km"));
  // "452.000" Number() ile 452 oluyordu: binlik noktayı at
  const km = kmHam ? Number(kmHam.replace(/[.\s]/g, "")) : null;
  if (km !== null && (!Number.isInteger(km) || km <= 0)) {
    return { hata: "Km değeri geçersiz (tam sayı olmalı)." };
  }

  const fisHam = formData.get("fisResmi");
  const fisDosya = fisHam instanceof File ? fisHam : null;
  const fisSonuc = await fisKaydet(fisDosya);
  if (fisSonuc && "hata" in fisSonuc) return fisSonuc;

  const giderAracId = await formdakiAracId(formData.get("aracId"), async () => (await aktifArac())?.id ?? null);
  await prisma.gider.create({
    data: {
      tarih,
      kategori,
      aciklama: metinOku(formData.get("aciklama")) || null,
      kdvli,
      kdvDahilMi,
      netTutar,
      kdvTutar,
      toplamTutar,
      litre,
      km,
      fisResmi: fisSonuc?.yol ?? null,
      aracId: giderAracId,
      ...odemeBilgi,
    },
  });
  // Yakıt fişindeki gösterge bakım takibini günceller
  if (kategori === "YAKIT" && km) {
    const { yakittanGostergeYaz } = await import("@/lib/yakit");
    await yakittanGostergeYaz(km, tarih, giderAracId).catch(() => null);
  }

  revalidatePath("/");
  revalidatePath("/giderler");
  revalidatePath("/muhasebeci");
  revalidatePath("/raporlar");
  // Liste "✓ Gider kaydedildi" göstersin (kayıt gerçekten bitti)
  redirect("/giderler?kayit=1");
}

export async function giderGuncelle(
  _oncekiDurum: FormSonuc,
  formData: FormData
): Promise<FormSonuc> {
  const id = Number(metinOku(formData.get("giderId")));
  if (!Number.isInteger(id) || id <= 0) return { hata: "Geçersiz gider." };

  const mevcut = await prisma.gider.findUnique({ where: { id } });
  if (!mevcut) return { hata: "Gider bulunamadı." };

  const tarih = tarihOku(formData.get("tarih"));
  if (!tarih) return { hata: "Geçerli bir tarih seçin." };

  const kategori = metinOku(formData.get("kategori"));
  if (!GIDER_KATEGORILERI.some((k) => k.kod === kategori)) {
    return { hata: "Geçerli bir kategori seçin." };
  }

  const tutarKurus = tlKurusaCevir(metinOku(formData.get("tutar")));
  if (tutarKurus === null || tutarKurus <= 0) {
    return { hata: "Geçerli bir tutar girin (örnek: 4.500 veya 4.500,75)." };
  }

  const kdvli = formData.get("kdvli") === "1";
  const kdvDahilMi = formData.get("kdvDahilMi") === "1";
  const { netTutar, kdvTutar, toplamTutar } = kdvHesapla(tutarKurus, kdvli, kdvDahilMi);

  const odemeBilgi = odemeOku(formData);
  if ("hata" in odemeBilgi) return odemeBilgi;

  const litreHam = metinOku(formData.get("litre"));
  const litre = litreHam ? Number(litreHam.replace(",", ".")) : null;
  if (litre !== null && (!Number.isFinite(litre) || litre <= 0)) {
    return { hata: "Litre değeri geçersiz." };
  }

  const kmHam = metinOku(formData.get("km"));
  // "452.000" Number() ile 452 oluyordu: binlik noktayı at
  const km = kmHam ? Number(kmHam.replace(/[.\s]/g, "")) : null;
  if (km !== null && (!Number.isInteger(km) || km <= 0)) {
    return { hata: "Km değeri geçersiz (tam sayı olmalı)." };
  }

  const fisSilinsin = formData.get("fisSil") === "1";
  const fisHam = formData.get("fisResmi");
  const fisDosya = fisHam instanceof File ? fisHam : null;
  let fisResmi = mevcut.fisResmi;

  if (fisSilinsin && !fisDosya) {
    await fisSil(mevcut.fisResmi);
    fisResmi = null;
  }

  if (fisDosya && fisDosya.size > 0) {
    const fisSonuc = await fisKaydet(fisDosya);
    if (fisSonuc && "hata" in fisSonuc) return fisSonuc;
    if (fisSonuc?.yol) {
      await fisSil(mevcut.fisResmi);
      fisResmi = fisSonuc.yol;
    }
  }

  const guncelAracId = await formdakiAracId(formData.get("aracId"), async () => mevcut.aracId);
  await prisma.gider.update({
    where: { id },
    data: {
      tarih,
      kategori,
      aciklama: metinOku(formData.get("aciklama")) || null,
      kdvli,
      kdvDahilMi,
      netTutar,
      kdvTutar,
      toplamTutar,
      litre,
      km,
      fisResmi,
      aracId: guncelAracId,
      ...odemeBilgi,
    },
  });
  if (kategori === "YAKIT" && km) {
    const { yakittanGostergeYaz } = await import("@/lib/yakit");
    await yakittanGostergeYaz(km, tarih, guncelAracId).catch(() => null);
  }

  revalidatePath("/");
  revalidatePath("/giderler");
  revalidatePath("/muhasebeci");
  revalidatePath("/raporlar");
  // Liste "✓ Gider kaydedildi" göstersin (kayıt gerçekten bitti)
  redirect("/giderler?kayit=1");
}

export async function giderSil(id: number): Promise<void> {
  const gider = await prisma.gider.findUnique({ where: { id } });
  if (gider) {
    await fisSil(gider.fisResmi);
    await prisma.gider.delete({ where: { id } });
  }
  revalidatePath("/");
  revalidatePath("/giderler");
  revalidatePath("/muhasebeci");
  revalidatePath("/raporlar");
}

export async function muhasebeciNumaraKaydet(
  _oncekiDurum: FormSonuc,
  formData: FormData
): Promise<FormSonuc> {
  let telefon = metinOku(formData.get("telefon")).replace(/[\s\-()]/g, "");
  if (telefon.startsWith("00")) telefon = "+" + telefon.slice(2);
  if (telefon.startsWith("0")) telefon = "+90" + telefon.slice(1);
  if (!telefon.startsWith("+") && /^90\d{10}$/.test(telefon)) {
    telefon = "+" + telefon;
  }
  if (!telefon.startsWith("+") && /^5\d{9}$/.test(telefon)) {
    telefon = "+90" + telefon;
  }

  if (!/^\+\d{10,15}$/.test(telefon)) {
    return {
      hata: "Geçerli bir telefon girin. Örnek: 05XX XXX XX XX veya +90 5XX XXX XX XX",
    };
  }

  await prisma.ayar.upsert({
    where: { anahtar: "muhasebeci_telefon" },
    create: { anahtar: "muhasebeci_telefon", deger: telefon },
    update: { deger: telefon },
  });

  revalidatePath("/muhasebeci");
  return null;
}

export async function hizliAraNumaraKaydet(
  _oncekiDurum: FormSonuc,
  formData: FormData
): Promise<FormSonuc> {
  let telefon = metinOku(formData.get("telefon")).replace(/[\s\-()]/g, "");
  if (telefon.startsWith("00")) telefon = "+" + telefon.slice(2);
  if (telefon.startsWith("0")) telefon = "+90" + telefon.slice(1);
  if (!telefon.startsWith("+") && /^90\d{10}$/.test(telefon)) {
    telefon = "+" + telefon;
  }
  if (!telefon.startsWith("+") && /^5\d{9}$/.test(telefon)) {
    telefon = "+90" + telefon;
  }

  if (!/^\+\d{10,15}$/.test(telefon)) {
    return {
      hata: "Geçerli bir telefon girin. Örnek: 05XX XXX XX XX",
    };
  }

  await prisma.ayar.upsert({
    where: { anahtar: "hizli_ara_telefon" },
    create: { anahtar: "hizli_ara_telefon", deger: telefon },
    update: { deger: telefon },
  });

  revalidatePath("/");
  revalidatePath("/ayarlar");
  return null;
}

export async function fisleriGonderildiIsaretle(idler: number[]): Promise<void> {
  if (idler.length === 0) return;
  await prisma.gider.updateMany({
    where: { id: { in: idler } },
    data: { gonderildi: true, gonderimTarihi: new Date() },
  });
  revalidatePath("/giderler");
  revalidatePath("/muhasebeci");
}

export async function kasaHareketEkle(
  _oncekiDurum: FormSonuc,
  formData: FormData
): Promise<FormSonuc> {
  const tarih = tarihOku(formData.get("tarih"));
  if (!tarih) return { hata: "Geçerli bir tarih seçin." };

  const tip = metinOku(formData.get("tip"));
  if (tip !== "GIRIS" && tip !== "CIKIS") {
    return { hata: "Giriş veya çıkış seçin." };
  }

  const tutarKurus = tlKurusaCevir(metinOku(formData.get("tutar")));
  if (tutarKurus === null || tutarKurus <= 0) {
    return { hata: "Geçerli bir tutar girin." };
  }

  await prisma.kasaHareket.create({
    data: {
      tarih,
      tip,
      tutar: tutarKurus,
      aciklama: metinOku(formData.get("aciklama")) || null,
    },
  });

  revalidatePath("/");
  revalidatePath("/kasa");
  revalidatePath("/para");
  // Kayıt bitince listede kısa "kaydedildi" bildirimi
  redirect("/para?sekme=kasa&kayit=1");
}

export async function kasaHareketSil(id: number): Promise<void> {
  if (!Number.isInteger(id) || id <= 0) return;
  await prisma.kasaHareket.delete({ where: { id } }).catch(() => null);
  revalidatePath("/");
  revalidatePath("/kasa");
  revalidatePath("/para");
}

/** "12.500" / "12500 km" → 12500; boş/geçersiz → null. */
function kmOku(deger: FormDataEntryValue | null): number | null {
  const rakam = metinOku(deger).replace(/[^\d]/g, "");
  if (!rakam) return null;
  const n = Number(rakam);
  return Number.isFinite(n) && n >= 0 && n < 10_000_000 ? n : null;
}

export type AracSonuc = { hata: string | null; tamam: boolean };

/** Ana sayfa km kartı: gösterge km, bakım aralığı, son bakım km. */
export async function aracKaydet(_onceki: AracSonuc, formData: FormData): Promise<AracSonuc> {
  const kmSayac = kmOku(formData.get("kmSayac"));
  const bakimAralikKm = kmOku(formData.get("bakimAralikKm"));
  const sonBakimKm = kmOku(formData.get("sonBakimKm"));
  if (bakimAralikKm !== null && (bakimAralikKm < 1000 || bakimAralikKm > 200_000)) {
    return { hata: "Bakım aralığı 1.000 ile 200.000 km arası olmalı.", tamam: false };
  }
  if (kmSayac !== null && sonBakimKm !== null && sonBakimKm > kmSayac) {
    return { hata: "Son bakım km'si göstergeden büyük olamaz.", tamam: false };
  }
  // Seçili araç (çoklu araçta km kartı aktif aracı düzenler)
  const mevcut = await aktifArac();
  const sayacDegisti = kmSayac !== null && kmSayac !== mevcut?.kmSayac;
  const data = {
    kmSayac,
    bakimAralikKm,
    sonBakimKm,
    ...(sayacDegisti ? { kmTarih: new Date() } : {}),
    // Bakım bilgisi değişince uyarılar baştan
    ...(sonBakimKm !== mevcut?.sonBakimKm || bakimAralikKm !== mevcut?.bakimAralikKm ? { bakimUyari: 0 } : {}),
  };
  if (mevcut) await prisma.arac.update({ where: { id: mevcut.id }, data });
  else await prisma.arac.create({ data: { ...data, aktif: true, kmTarih: kmSayac !== null ? new Date() : null } });
  revalidatePath("/");
  revalidatePath("/arac");
  return { hata: null, tamam: true };
}

/** "Bakım yapıldı": son bakım = şu anki (tahmini) gösterge. */
export async function bakimYapildi(): Promise<void> {
  const { kmOzeti } = await import("@/lib/seferKm");
  const ozet = await kmOzeti();
  if (!ozet.arac || ozet.tahminiSayac === null) return;
  await prisma.arac.update({
    where: { id: ozet.arac.id },
    data: { sonBakimKm: ozet.tahminiSayac, kmSayac: ozet.tahminiSayac, kmTarih: new Date(), bakimUyari: 0 },
  });
  revalidatePath("/");
  revalidatePath("/arac");
}

export type BelgeSonuc = { hata: string | null; tamam: boolean };

/** Belge ekle (id yoksa) ya da bitiş tarihini güncelle (yenilendi). */
export async function belgeKaydet(_onceki: BelgeSonuc, formData: FormData): Promise<BelgeSonuc> {
  const { BELGE_TURLERI } = await import("@/lib/belge");
  const id = Number(metinOku(formData.get("belgeId")));
  const bitis = tarihOku(formData.get("bitis"));
  if (!bitis) return { hata: "Bitiş tarihini seç.", tamam: false };
  if (Number.isInteger(id) && id > 0) {
    // Yeni tarih = yenilendi: uyarılar baştan
    await prisma.belge.update({ where: { id }, data: { bitis, uyari: 0 } }).catch(() => null);
  } else {
    const tur = metinOku(formData.get("tur"));
    if (!BELGE_TURLERI.some((t) => t.kod === tur)) return { hata: "Belge türünü seç.", tamam: false };
    const ad = metinOku(formData.get("ad")) || null;
    if (tur === "DIGER" && !ad) return { hata: "Diğer için belgenin adını yaz.", tamam: false };
    await prisma.belge.create({ data: { tur, ad, bitis } });
  }
  revalidatePath("/");
  revalidatePath("/arac");
  return { hata: null, tamam: true };
}

export async function belgeSil(id: number): Promise<void> {
  if (!Number.isInteger(id) || id <= 0) return;
  await prisma.belge.delete({ where: { id } }).catch(() => null);
  revalidatePath("/");
  revalidatePath("/arac");
}

export type KartSonuc = { hata: string | null; tamam: boolean };

/** Kart ekle / güncelle. Borç değişince yeni ekstre sayılır: ödemeler ondan düşer. */
export async function kartKaydet(_onceki: KartSonuc, formData: FormData): Promise<KartSonuc> {
  const id = Number(metinOku(formData.get("kartId")));
  const ad = metinOku(formData.get("ad"));
  const gun = Number(metinOku(formData.get("sonOdemeGunu")));
  const borc = tlKurusaCevir(metinOku(formData.get("borc")) || "0");
  if (!ad) return { hata: "Kartın adını yaz (örn. Garanti Bonus).", tamam: false };
  if (!Number.isInteger(gun) || gun < 1 || gun > 31) return { hata: "Son ödeme günü 1–31 arası olmalı.", tamam: false };
  if (borc === null || borc < 0) return { hata: "Borç tutarı geçersiz.", tamam: false };
  if (Number.isInteger(id) && id > 0) {
    const mevcut = await prisma.krediKarti.findUnique({ where: { id } });
    if (!mevcut) return { hata: "Kart bulunamadı.", tamam: false };
    // Aynı tutarda yeni ekstre de olabilir: formda ayrıca işaretlenir
    const yeniEkstre = borc !== mevcut.borc || formData.get("yeniEkstre") === "1";
    await prisma.krediKarti.update({
      where: { id },
      data: { ad, sonOdemeGunu: gun, borc, ...(yeniEkstre ? { borcTarih: new Date(), uyari: null } : {}) },
    });
  } else {
    await prisma.krediKarti.create({ data: { ad, sonOdemeGunu: gun, borc } });
  }
  revalidatePath("/");
  revalidatePath("/kartlar");
  return { hata: null, tamam: true };
}

/** Kart ödemesi: kalan borçtan düşer, ay sonu net kalanda gider sayılır. */
export async function kartOdemeYap(kartId: number, tutarYazi: string): Promise<KartSonuc> {
  const tutar = tlKurusaCevir(tutarYazi);
  if (!Number.isInteger(kartId) || kartId <= 0) return { hata: "Kart bulunamadı.", tamam: false };
  if (tutar === null || tutar <= 0) return { hata: "Ödeme tutarını yaz (örn. 5.000).", tamam: false };
  if (!(await prisma.krediKarti.findUnique({ where: { id: kartId }, select: { id: true } }))) {
    return { hata: "Kart bulunamadı (silinmiş olabilir).", tamam: false };
  }
  await prisma.kartOdeme.create({ data: { kartId, tutar } });
  revalidatePath("/");
  revalidatePath("/kartlar");
  return { hata: null, tamam: true };
}

export async function kartSil(id: number): Promise<void> {
  if (!Number.isInteger(id) || id <= 0) return;
  await prisma.krediKarti.delete({ where: { id } }).catch(() => null);
  revalidatePath("/");
  revalidatePath("/kartlar");
}

export type VeresiyeSonuc = { hata: string | null; tamam: boolean };

export async function veresiyeOdemeYap(yer: string, tutarYazi: string): Promise<VeresiyeSonuc> {
  const ad = yer.trim();
  const tutar = tlKurusaCevir(tutarYazi);
  if (!ad) return { hata: "Yer bulunamadı.", tamam: false };
  if (tutar === null || tutar <= 0) return { hata: "Ödeme tutarını yaz (örn. 5.000).", tamam: false };
  await prisma.veresiyeOdeme.create({ data: { yer: ad, tutar } });
  revalidatePath("/");
  revalidatePath("/veresiye");
  return { hata: null, tamam: true };
}
