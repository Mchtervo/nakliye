/**
 * Eğlence modu (yalnız açılan hesaplarda: Ayar "eglence_modu" = "1").
 * Ayın kaplumbağası (en az km), mazot canavarı (en çok yakıt), dinlenme modu (3 gün sefersiz),
 * dönemsel fotoğraf süsleri, ceza çarkı, sefer kaydında şaka mesajı + sesli tepki.
 */
import { prisma } from "@/lib/prisma";
import { ayAraligi } from "@/lib/tarih";
import { seferKmTahmini } from "@/lib/seferYer";
import { ayinElemaniOku } from "@/lib/ayinElemani";

export const EGLENCE_ANAHTAR = "eglence_modu";
const CARK_ANAHTAR = "ceza_carki";
const UYKU_GUN = 3;

export const CEZALAR = [
  "Çayları sen ısmarlıyorsun ☕",
  "Bu ay tır yıkama senden 🧽",
  "Herkese simit + ayran 🥯",
  "Bir hafta herkes sana 'Prenses' diyecek 👸",
  "Kahvaltı ısmarlıyorsun 🍳",
  "Kabinleri sen temizliyorsun 🧹",
  "Lahmacun ısmarlıyorsun 🌯",
  "Şanslısın, ceza yok! 🍀",
];

export type Maske = "noel" | "bayram" | "bayrak" | null;

export async function eglenceModu(): Promise<boolean> {
  const a = await prisma.ayar.findUnique({ where: { anahtar: EGLENCE_ANAHTAR } }).catch(() => null);
  return a?.deger === "1";
}

function trSimdi() {
  const tr = new Date(Date.now() + 3 * 60 * 60 * 1000);
  return { yil: tr.getUTCFullYear(), ay: tr.getUTCMonth() + 1, gun: tr.getUTCDate() };
}

// Bayram tarihleri (yaklaşık, arife dahil). Yeni yıllar eklenebilir.
const BAYRAMLAR: [string, string][] = [
  ["2027-03-09", "2027-03-12"],
  ["2027-05-15", "2027-05-19"],
  ["2028-02-25", "2028-02-29"],
  ["2028-05-03", "2028-05-08"],
  ["2029-02-13", "2029-02-17"],
  ["2029-04-22", "2029-04-27"],
];
const MILLI = ["04-23", "05-19", "08-30", "10-29"];

export function bugununMaskesi(): Maske {
  const { yil, ay, gun } = trSimdi();
  const ag = `${String(ay).padStart(2, "0")}-${String(gun).padStart(2, "0")}`;
  const tam = `${yil}-${ag}`;
  if ((ay === 12 && gun >= 15) || (ay === 1 && gun <= 6)) return "noel";
  if (BAYRAMLAR.some(([b, s]) => tam >= b && tam <= s)) return "bayram";
  if (MILLI.includes(ag)) return "bayrak";
  return null;
}

export type TirEglence = { kaplumbaga: boolean; canavar: boolean; uyuyor: boolean };

export type EglenceVeri = {
  maske: Maske;
  tir: Record<number, TirEglence>;
  /** Ceza çarkı: geçen ayın prensesi için */
  cark: { ay: string; ayAdi: string; prensesAd: string; indeks: number | null } | null;
};

/** Geçen ayın en az km yapan ve en çok yakıt harcayan tırı + 3 gündür sefersiz tırlar. */
export async function eglenceVerisi(): Promise<EglenceVeri | null> {
  if (!(await eglenceModu())) return null;
  const s = trSimdi();
  const oy = s.ay === 1 ? s.yil - 1 : s.yil;
  const oa = s.ay === 1 ? 12 : s.ay - 1;
  const { bas, son } = ayAraligi(oy, oa);
  const [araclar, yukler, yakitlar, sonSeferler, eleman, carkSatir] = await Promise.all([
    prisma.arac.findMany({ orderBy: { id: "asc" }, select: { id: true } }),
    prisma.yuk.findMany({ where: { tarih: { gte: bas, lt: son } }, select: { aracId: true, km: true, nereden: true, nereye: true } }),
    prisma.gider.findMany({ where: { tarih: { gte: bas, lt: son }, kategori: "YAKIT" }, select: { aracId: true, toplamTutar: true } }),
    prisma.yuk.groupBy({ by: ["aracId"], _max: { tarih: true } }),
    ayinElemaniOku().catch(() => null),
    prisma.ayar.findUnique({ where: { anahtar: CARK_ANAHTAR } }),
  ]);
  const ilkId = araclar[0]?.id ?? null;
  const tir: Record<number, TirEglence> = {};
  for (const a of araclar) tir[a.id] = { kaplumbaga: false, canavar: false, uyuyor: false };

  if (araclar.length >= 2) {
    const km = new Map<number, number>();
    for (const y of yukler) {
      const id = y.aracId ?? ilkId;
      if (id == null) continue;
      km.set(id, (km.get(id) ?? 0) + (y.km ?? seferKmTahmini(y.nereden, y.nereye) ?? 0));
    }
    // Yalnız o ay sefer yapanlar arasında en az km
    const kmSira = [...km.entries()].filter(([, k]) => k > 0).sort((a, b) => a[1] - b[1]);
    if (kmSira.length >= 2 && tir[kmSira[0][0]]) tir[kmSira[0][0]].kaplumbaga = true;

    const yakit = new Map<number, number>();
    for (const g of yakitlar) {
      const id = g.aracId ?? ilkId;
      if (id == null) continue;
      yakit.set(id, (yakit.get(id) ?? 0) + g.toplamTutar);
    }
    const yakitSira = [...yakit.entries()].filter(([, t]) => t > 0).sort((a, b) => b[1] - a[1]);
    if (yakitSira.length >= 2 && tir[yakitSira[0][0]]) tir[yakitSira[0][0]].canavar = true;
  }

  const sinir = Date.now() - UYKU_GUN * 24 * 60 * 60 * 1000;
  const sonTarih = new Map<number, number>();
  for (const r of sonSeferler) {
    const id = r.aracId ?? ilkId;
    if (id == null || !r._max.tarih) continue;
    sonTarih.set(id, Math.max(sonTarih.get(id) ?? 0, r._max.tarih.getTime()));
  }
  for (const [id, t] of sonTarih) if (tir[id] && t < sinir) tir[id].uyuyor = true;

  let cark: EglenceVeri["cark"] = null;
  if (eleman?.prenses) {
    let indeks: number | null = null;
    try {
      const j = carkSatir?.deger ? (JSON.parse(carkSatir.deger) as { ay: string; indeks: number }) : null;
      if (j?.ay === eleman.ay) indeks = j.indeks;
    } catch {
      indeks = null;
    }
    cark = { ay: eleman.ay, ayAdi: eleman.ayAdi, prensesAd: eleman.prenses.ad, indeks };
  }
  return { maske: bugununMaskesi(), tir, cark };
}

/** Çarkı çevir: sonuç sunucuda seçilir, ay başına bir kez saklanır. */
export async function carkCevirKaydet(): Promise<{ indeks: number } | { hata: string }> {
  if (!(await eglenceModu())) return { hata: "Kapalı." };
  const eleman = await ayinElemaniOku().catch(() => null);
  if (!eleman?.prenses) return { hata: "Bu ay prenses yok." };
  const satir = await prisma.ayar.findUnique({ where: { anahtar: CARK_ANAHTAR } });
  try {
    const j = satir?.deger ? (JSON.parse(satir.deger) as { ay: string; indeks: number }) : null;
    if (j?.ay === eleman.ay) return { indeks: j.indeks };
  } catch {
    /* bozuk kayıt: yeniden çevir */
  }
  const indeks = Math.floor(Math.random() * CEZALAR.length);
  const deger = JSON.stringify({ ay: eleman.ay, indeks });
  await prisma.ayar.upsert({ where: { anahtar: CARK_ANAHTAR }, update: { deger }, create: { anahtar: CARK_ANAHTAR, deger } });
  return { indeks };
}

/** Sefer formu için: tır başına şoför adı + unvanlar (şaka mesajı seçmek için). */
export async function sakaBilgisi(): Promise<Record<number, { ad: string; unvanlar: string[] }> | null> {
  const e = await eglenceVerisi();
  if (!e) return null;
  const [araclar, eleman] = await Promise.all([
    prisma.arac.findMany({ select: { id: true, ad: true, plaka: true, sofor: true } }),
    ayinElemaniOku().catch(() => null),
  ]);
  const sonuc: Record<number, { ad: string; unvanlar: string[] }> = {};
  for (const a of araclar) {
    const u: string[] = [];
    const t = e.tir[a.id];
    if (t?.uyuyor) u.push("uyuyan");
    if (eleman?.prenses?.aracId === a.id) u.push("prenses");
    if (eleman?.aracId === a.id) u.push("eleman");
    if (t?.kaplumbaga) u.push("kaplumbaga");
    if (t?.canavar) u.push("canavar");
    sonuc[a.id] = { ad: (a.sofor || a.plaka || a.ad).split(" ")[0], unvanlar: u };
  }
  return sonuc;
}
