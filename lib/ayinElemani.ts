/**
 * Ayın elemanı: biten ayda en çok kâr eden şoför (eşitlikte cirosu yüksek olan).
 * En az iki tır olmalı ve kazananın o ay en az bir seferi olmalı.
 * Sonuç hesabın kendi defterinde (Ayar) saklanır; ayın ilk günü telefona bildirilir,
 * uygulamaya giren her telefonda bir kez kutlama oynar, ilk 7 gün rozet görünür.
 */
import { prisma } from "@/lib/prisma";
import { aiTercihleriOku } from "@/lib/ayarlar";
import { gelenKutusunaEkle } from "@/lib/bildirim/gelenKutusu";
import { pushGonder, pushKullanilabilir } from "@/lib/bildirim/push";
import { ayAraligi } from "@/lib/tarih";
import { tirHesabi } from "@/lib/tirHesap";
import { tirBazliOzet } from "@/lib/tirOzet";

const BILDIRIM_ANAHTAR = "ayin_elemani_bildirim";
export const ROZET_GUN = 7;

export type AyinElemani = {
  /** Kazanılan ay: "2026-10" */
  ay: string;
  /** "Ekim" */
  ayAdi: string;
  aracId: number;
  ad: string;
  plaka: string | null;
  foto: string | null;
  kar: number;
  ciro: number;
  sefer: number;
  /** Unvan gösterilsin mi (ay boyu açık) */
  rozet: boolean;
  /** Ayın ilk 7 günü: her açılışta kutlama oynar */
  ilkHafta: boolean;
  ikinciAracId: number | null;
  /** Ayın sonuncusu (şakacıktan "Ayın prensesi"); 2'den az seferli tır varsa yok */
  prenses: AyinPrensesi | null;
};

export type AyinPrensesi = { aracId: number; ad: string; plaka: string | null; foto: string | null; kar: number; ciro: number; sefer: number };

type Kayit = {
  ay: string;
  aracId: number | null;
  kar: number;
  ciro: number;
  sefer: number;
  /** Eski kayıtlarda yok (undefined) → yeniden hesaplanır */
  son?: Sira | null;
  /** Ayın ikincisi (en az 3 seferli tır varsa) */
  ikinci?: Sira | null;
};
type Sira = { aracId: number; kar: number; ciro: number; sefer: number };
const SIRALAMA_ANAHTAR = "ay_siralamalari";

function trBugun(): { yil: number; ay: number; gun: number; saat: number } {
  const tr = new Date(Date.now() + 3 * 60 * 60 * 1000);
  return { yil: tr.getUTCFullYear(), ay: tr.getUTCMonth() + 1, gun: tr.getUTCDate(), saat: tr.getUTCHours() };
}

function oncekiAy(): { yil: number; ay: number; anahtar: string } {
  const b = trBugun();
  const yil = b.ay === 1 ? b.yil - 1 : b.yil;
  const ay = b.ay === 1 ? 12 : b.ay - 1;
  return { yil, ay, anahtar: `${yil}-${String(ay).padStart(2, "0")}` };
}

async function hesapla(yil: number, ay: number, anahtar: string): Promise<Kayit> {
  const { bas, son } = ayAraligi(yil, ay);
  const tirlar = await tirBazliOzet(bas, son);
  const bos: Kayit = { ay: anahtar, aracId: null, kar: 0, ciro: 0, sefer: 0, son: null, ikinci: null };
  if (tirlar.length < 2) return bos;
  const sirali = tirlar
    .filter((t) => t.sefer > 0)
    .map((t) => ({ t, kar: tirHesabi(t).kar }))
    .sort((a, b) => b.kar - a.kar || b.t.gelir - a.t.gelir);
  const ilk = sirali[0];
  if (!ilk || ilk.kar <= 0) return bos;
  const sonuncu = sirali.length >= 2 ? sirali[sirali.length - 1] : null;
  const sonKayit = sonuncu ? { aracId: sonuncu.t.id, kar: sonuncu.kar, ciro: sonuncu.t.gelir, sefer: sonuncu.t.sefer } : null;
  const iki = sirali.length >= 3 ? sirali[1] : null;
  const ikinci = iki ? { aracId: iki.t.id, kar: iki.kar, ciro: iki.t.gelir, sefer: iki.t.sefer } : null;
  return { ay: anahtar, aracId: ilk.t.id, kar: ilk.kar, ciro: ilk.t.gelir, sefer: ilk.t.sefer, son: sonKayit, ikinci };
}

async function siralamalariOku(): Promise<Record<string, Kayit>> {
  const satir = await prisma.ayar.findUnique({ where: { anahtar: SIRALAMA_ANAHTAR } });
  try {
    return satir?.deger ? (JSON.parse(satir.deger) as Record<string, Kayit>) : {};
  } catch {
    return {};
  }
}

/** Biten ayların sıralaması (1., 2., sonuncu). Hesaplanan aylar saklanır, eksikler hesaplanır. */
async function ayKayitlari(aylar: { yil: number; ay: number; anahtar: string }[]): Promise<Record<string, Kayit>> {
  const harita = await siralamalariOku();
  let degisti = false;
  for (const a of aylar) {
    const k = harita[a.anahtar];
    if (k && k.son !== undefined && k.ikinci !== undefined) continue;
    harita[a.anahtar] = await hesapla(a.yil, a.ay, a.anahtar);
    degisti = true;
  }
  if (degisti) {
    const deger = JSON.stringify(harita);
    await prisma.ayar.upsert({ where: { anahtar: SIRALAMA_ANAHTAR }, update: { deger }, create: { anahtar: SIRALAMA_ANAHTAR, deger } });
  }
  return harita;
}

/** Biten ayın kazananı (ilk çağrıda hesaplanıp saklanır). Kazanan yoksa null. */
export async function ayinElemaniOku(): Promise<AyinElemani | null> {
  const o = oncekiAy();
  const { yil, ay, anahtar } = o;
  const kayit = (await ayKayitlari([o]))[anahtar];
  if (!kayit || kayit.aracId === null) return null;
  // Ad ve fotoğraf güncel hâliyle (sonradan fotoğraf eklenmiş olabilir)
  const arac = await prisma.arac.findUnique({ where: { id: kayit.aracId }, select: { ad: true, plaka: true, sofor: true, soforFoto: true } });
  if (!arac) return null;
  let prenses: AyinPrensesi | null = null;
  if (kayit.son) {
    const p = await prisma.arac.findUnique({ where: { id: kayit.son.aracId }, select: { ad: true, plaka: true, sofor: true, soforFoto: true } });
    if (p)
      prenses = {
        aracId: kayit.son.aracId,
        ad: p.sofor || p.plaka || p.ad,
        plaka: p.sofor ? p.plaka : null,
        foto: p.soforFoto,
        kar: kayit.son.kar,
        ciro: kayit.son.ciro,
        sefer: kayit.son.sefer,
      };
  }
  return {
    ay: anahtar,
    ayAdi: new Intl.DateTimeFormat("tr-TR", { month: "long" }).format(new Date(yil, ay - 1, 1)),
    aracId: kayit.aracId,
    ad: arac.sofor || arac.plaka || arac.ad,
    plaka: arac.sofor ? arac.plaka : null,
    foto: arac.soforFoto,
    kar: kayit.kar,
    ciro: kayit.ciro,
    sefer: kayit.sefer,
    // Unvanlar (şerit, çerçeve, rozet) gelecek ayın sonucu çıkana kadar kalır
    rozet: true,
    ilkHafta: trBugun().gun <= ROZET_GUN,
    ikinciAracId: kayit.ikinci?.aracId ?? null,
    prenses,
  };
}

/** Zamanlanmış görev: ayın ilk 3 günü, 09:00'dan sonra bir kez "Ayın elemanı belli oldu" bildirimi. */
export async function ayinElemaniBildir(): Promise<boolean> {
  const b = trBugun();
  if (b.gun > 3 || b.saat < 9 || b.saat >= 22) return false;
  const { anahtar } = oncekiAy();
  const son = await prisma.ayar.findUnique({ where: { anahtar: BILDIRIM_ANAHTAR } });
  if (son?.deger === anahtar) return false;
  await prisma.ayar.upsert({ where: { anahtar: BILDIRIM_ANAHTAR }, update: { deger: anahtar }, create: { anahtar: BILDIRIM_ANAHTAR, deger: anahtar } });
  const k = await ayinElemaniOku();
  if (!k) return false;
  const baslik = `🏆 ${k.ayAdi} ayının elemanı belli oldu!`;
  const metin = "Kim kazandı? Görmek için dokun 🎉";
  const url = "/?kutlama=1";
  const tercih = await aiTercihleriOku();
  if (tercih.pushAcik && pushKullanilabilir()) await pushGonder({ baslik, metin, url });
  else await gelenKutusunaEkle({ baslik, metin, url });
  return true;
}

export type PuanSatiri = { aracId: number; ad: string; plaka: string | null; foto: string | null; birinci: number; ikinci: number; ucuncu: number; puan: number };
export type AySonucu = { ay: string; ayAdi: string; birinci: number | null; ikinci: number | null; ucuncu: number | null };
export const PUAN = { birinci: 3, ikinci: 2, ucuncu: 1 } as const;

/** Tüm biten ayların sıralaması + şoför başına puan (1.=3, 2.=2, 3./sonuncu=1). */
export async function puanTablosu(): Promise<{ satirlar: PuanSatiri[]; aylar: AySonucu[]; araclar: Record<number, { ad: string; foto: string | null }> }> {
  const ilk = await prisma.yuk.findFirst({ orderBy: { tarih: "asc" }, select: { tarih: true } });
  const o = oncekiAy();
  const aylar: { yil: number; ay: number; anahtar: string }[] = [];
  if (ilk) {
    const tr = new Date(ilk.tarih.getTime() + 3 * 60 * 60 * 1000);
    let yil = tr.getUTCFullYear();
    let ay = tr.getUTCMonth() + 1;
    while (yil < o.yil || (yil === o.yil && ay <= o.ay)) {
      aylar.push({ yil, ay, anahtar: `${yil}-${String(ay).padStart(2, "0")}` });
      ay += 1;
      if (ay > 12) {
        ay = 1;
        yil += 1;
      }
      if (aylar.length > 60) break;
    }
  }
  const harita = aylar.length ? await ayKayitlari(aylar) : {};
  const araclar = await prisma.arac.findMany({ select: { id: true, ad: true, plaka: true, sofor: true, soforFoto: true } });
  const aracBilgi: Record<number, { ad: string; foto: string | null }> = {};
  const satirlar = new Map<number, PuanSatiri>();
  for (const a of araclar) {
    aracBilgi[a.id] = { ad: a.sofor || a.plaka || a.ad, foto: a.soforFoto };
  }
  const ekle = (id: number | null | undefined, alan: "birinci" | "ikinci" | "ucuncu") => {
    if (id == null) return;
    const a = araclar.find((x) => x.id === id);
    if (!a) return;
    const s = satirlar.get(id) ?? { aracId: id, ad: a.sofor || a.plaka || a.ad, plaka: a.sofor ? a.plaka : null, foto: a.soforFoto, birinci: 0, ikinci: 0, ucuncu: 0, puan: 0 };
    s[alan] += 1;
    s.puan += PUAN[alan];
    satirlar.set(id, s);
  };
  const sonuc: AySonucu[] = [];
  for (const a of [...aylar].reverse()) {
    const k = harita[a.anahtar];
    if (!k || k.aracId === null) continue;
    ekle(k.aracId, "birinci");
    ekle(k.ikinci?.aracId, "ikinci");
    ekle(k.son?.aracId, "ucuncu");
    sonuc.push({
      ay: a.anahtar,
      ayAdi: new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric" }).format(new Date(a.yil, a.ay - 1, 1)),
      birinci: k.aracId,
      ikinci: k.ikinci?.aracId ?? null,
      ucuncu: k.son?.aracId ?? null,
    });
  }
  const sirali = [...satirlar.values()].sort((x, y) => y.puan - x.puan || y.birinci - x.birinci || y.ikinci - x.ikinci);
  return { satirlar: sirali, aylar: sonuc, araclar: aracBilgi };
}
