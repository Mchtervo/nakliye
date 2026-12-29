/**
 * WhatsApp yük grupları (Baileys bağlı cihaz). Okuyucu: scripts/whatsapp-daemon.ts.
 * Mesajlar Telegram ile aynı kuyruğa (mesajlariKuyrugaAl) yazılır.
 */
import { hatAnahtari, WA_GIRIS_ANAHTAR, WA_HAT, WA_UYELIK_ANAHTAR } from "@/lib/kaynaklar/waHat";
import {
  davetSahiplikNotu,
  davetSahiplikTaze,
  DIGER_HAT_UYE_NOTU,
  digerHatUyeNotuJid,
} from "@/lib/kaynaklar/waSahiplik";
import { prisma } from "@/lib/prisma";
import { illeriBul, sadelestir } from "@/lib/iller";
import { cepTelefonlariCikar, cepTelefonNormalize } from "@/lib/kaynaklar/onFiltre";

export const WHATSAPP_GRUP = "WHATSAPP_GRUP";

/**
 * Yalnızca adı yük/nakliye grubu gibi görünenler kaydedilir ve okunur;
 * kişisel gruplar (aile, okul…) DB'ye hiç yazılmaz.
 */
const YUK_GRUBU_KALIP =
  /\b(yuk|yukler|yukleme|nakliye|nakliyat|lojistik|tir|tirlar|kamyon|kamyoncu|tasima|tasimacilik|tasiyici|sevkiyat|ambar|koop|kooperatif|garaj|komisyon|parsiyel|frigo|dorse|tenteli|navlun|sofor|arac|araclar|kirkayak|damper|lowbed|transport|logistics)\w*/;

const AGIR_VASITA_KALIP = /\b(tir|tirlar|kamyon|kamyoncu|kirkayak|dorse|tenteli|frigo|lowbed|damper)\b/;

/**
 * Adı yük grubu gibi görünse de işimize yaramayanlar: evden eve, sadece kamyonet/panelvan,
 * araç alım-satım/oto pazarı, iş ilanı, tamirci, kurtarıcı.
 * Not: "TÜRKİYE TIR KAMYON KAMYONET YÜK GRUBU" veya "NAKLİYECİLER YÜK PAZARI" gibi karma tır grupları KORUNUR!
 */
const KESIN_ALAKASIZ_KALIP =
  /\b(evden eve|ev tasima|alim satim|alim satimi|satilik|ikinci el|2 el|oto pazar|oto pazari|arac pazar|arac pazari|sofor is|sofor araniyor|tamir|tamirci|tamircileri|kurtarici|oto kurtarma|yedek parca|sigorta|kiralik|tir pazari|kamyon pazari|dorse pazari|arac vitrini|aracvitrini|ilan pazari|firsat araclari|gorselleri|hasta bakici|hasta bakicisi|emlak|gayrimenkul|arsa|arazi|e fatura|e-fatura|efatura|garson|garsonlar|pideciler|kebabcilar)\b/;
const HAFIF_TICARI_KALIP = /\b(kamyonet|panelvan|panel van|minivan|moto kurye)\b/;

export function alakasizGrupAdiMi(ad: string): boolean {
  const sade = sadelestir(ad);
  if (KESIN_ALAKASIZ_KALIP.test(sade)) return true;
  // "Yük Var: Nakliye İş İlanları" en verimli grubumuz: "iş ilanları" yalnız yük/nakliye demeyen adda alakasızdır
  if (/\bis ilanlari\b/.test(sade) && !/\b(yuk|nakliye|nakliyat|lojistik)/.test(sade)) return true;
  if (HAFIF_TICARI_KALIP.test(sade) && !AGIR_VASITA_KALIP.test(sade)) return true;
  return false;
}

export function yukGrubuAdiMi(ad: string): boolean {
  const sade = sadelestir(ad);
  return YUK_GRUBU_KALIP.test(sade) && !alakasizGrupAdiMi(ad);
}

/** Davet açıklamasına bakarken tek "araç" kelimesi yetmez ("yatırım aracı"): en az iki ayrı yük kelimesi. */
export function yukAciklamasiMi(aciklama: string): boolean {
  if (!yukGrubuAdiMi(aciklama)) return false;
  const k = sadelestir(aciklama).match(new RegExp(YUK_GRUBU_KALIP.source, "g")) ?? [];
  return new Set(k).size >= 2;
}

/** "KYR TAŞIMACILIK SEVKİYAT 7" → "kyr tasimacilik sevkiyat": aynı firmanın numaralı grupları tek seri. */
export function grupSerisi(ad: string): string {
  return sadelestir(ad).replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
}

/** Aynı seriden en çok bu kadar gruba girilir; fazlası aynı yükü tekrar eder, sıranın sonuna kalır. */
export const SERI_EN_COK = 2;
export const SERI_SON_ONCELIK = -50;

/** Üye olunan gruplardan kaçı aynı seriden. */
export async function ayniSeriUyelik(ad: string, uyeler: Iterable<string>): Promise<number> {
  const seri = grupSerisi(ad);
  if (!seri) return 0;
  const g = await prisma.ilanKaynagi.findMany({
    where: { tur: WHATSAPP_GRUP, hedef: { in: [...uyeler] } },
    select: { ad: true },
  });
  return g.filter((x) => grupSerisi(x.ad) === seri).length;
}

/** Seri kopyası: davet kapanmaz, sıranın sonuna iner. */
export async function davetSonaBirak(id: number, ad: string): Promise<void> {
  await prisma.ilanKaynagi.update({
    where: { id },
    data: { ad: ad.slice(0, 120), oncelik: SERI_SON_ONCELIK, sonHata: "Sırada — aynı firmanın kopya grubu, sona bırakıldı" },
  });
}

export type WhatsappGrubu = { jid: string; ad: string; uyeSayisi: number | null };

/**
 * Katılınan yük gruplarını kaynak tablosuna yazar; panelden kapatılan
 * grubun durumunu ezmez. Dönüş: kaydedilen yük grubu adedi.
 */
export async function whatsappGruplariniEsitle(gruplar: WhatsappGrubu[]): Promise<number> {
  // Yeniden girilen eski grup: kaydı "Üyelik bitti" ile PASIF kalmışsa okunmaz — tekrar aç.
  if (gruplar.length > 0) {
    await prisma.ilanKaynagi.updateMany({
      where: {
        tur: WHATSAPP_GRUP,
        hedef: { in: gruplar.map((g) => g.jid) },
        durum: "PASIF",
        sonHata: { startsWith: "Üyelik bitti" },
      },
      data: { aktif: true, durum: "AKTIF", sonHata: "Yeniden üye olundu" },
    });
  }
  let adet = 0;
  for (const g of gruplar) {
    const ad = g.ad.trim();
    if (!ad || !yukGrubuAdiMi(ad)) continue;
    adet += 1;
    await prisma.ilanKaynagi.upsert({
      where: { tur_hedef: { tur: WHATSAPP_GRUP, hedef: g.jid } },
      update: { ad, uyeSayisi: g.uyeSayisi },
      create: {
        tur: WHATSAPP_GRUP,
        hedef: g.jid,
        ad,
        uyeSayisi: g.uyeSayisi,
        aktif: true,
        durum: "AKTIF",
      },
    });
  }
  return adet;
}

const WA_DAVET_KALIP =
  /(?:https?:\/\/)?(?:www\.)?(chat\.whatsapp\.com\/(?:invite\/)?|(?:whatsapp\.com|wa\.me)\/channel\/)([A-Za-z0-9_-]{16,})(?![A-Za-z0-9_-]|…|\.{3})/gi;

export type WhatsappLinkTip = "grup" | "kanal";

export type WhatsappLink = { tip: WhatsappLinkTip; kod: string };

/** WhatsApp kanal davet kodları genelde 0029 ile başlar. */
export function kanalKoduMu(kod: string): boolean {
  return kod.startsWith("0029");
}

export function whatsappLinkleri(metin: string): WhatsappLink[] {
  const cikti: WhatsappLink[] = [];
  const gorulen = new Set<string>();
  const re = new RegExp(WA_DAVET_KALIP.source, "gi");
  let m: RegExpExecArray | null;
  while ((m = re.exec(metin)) !== null) {
    const yol = m[1] || "";
    const kod = m[2];
    if (!kod || /^(?:invite|channel)$/i.test(kod) || gorulen.has(kod)) continue;
    gorulen.add(kod);
    const tip: WhatsappLinkTip =
      /channel/i.test(yol) || kanalKoduMu(kod) ? "kanal" : "grup";
    cikti.push({ tip, kod });
  }
  return cikti;
}

export function whatsappDavetKodlari(metin: string): string[] {
  return whatsappLinkleri(metin).map((l) => l.kod);
}

export function whatsappDavetUrl(kod: string): string {
  return `https://chat.whatsapp.com/${kod}`;
}

export function whatsappKanalUrl(kod: string): string {
  return `https://www.whatsapp.com/channel/${kod}`;
}

/** Herkese açık, Ankara/koridor civarı davetler. Sanal numara günde birkaçına kendi girer. */
const BILINEN_DAVETLER = [
  "BW9NmtsjshxE0Cq5xTqZ7V",
  "EWeW56jhh0IHvpADg8bMs8",
  "CKAnkHWFL6rKOd99ZliDmt",
  // 2026-10-28: Facebook/Instagram/ilan sitelerinde açık paylaşılmış nakliye grupları.
  // Numara girmeden önce grup adını kontrol eder; yük grubu değilse girmez.
  "BO2tWW3kLXRG8JOT88Tm8C", // Ankara Net Nakliyat
  "I8vX7ZgNR3O8kKlgO80O55", // Ankara Ostim/Akyurt ilanında paylaşılan grup
  "D5f52IZrvau6LQSJUoEMpX", // Gebze Nakliyeciler Sitesi
  "G15ZnH08nDM7aYaTrkXoCu", // Gebze Nakliyeciler Sitesi (2)
  "CQRM9CbLVVcB9kCRz3coRW", // Kocaeli nakliye grubu
  "KQaryc8coziAJ8Of4bxkum", // 7/24 Yük Paylaşım Nakliye Lojistik
  "Bbe46M0k6931RbwcwMHinn", // Tüm Nakliyeciler Burada
  "LWHyGtCl3p10qQUFvBqHDe", // Tüm Türkiye nakliye
  "INHANQG8iTB3unbiIVLL1D", // Tırcılar / kamyoncular
  "C1bdcvhAwPU3yGoUSYAch7", // CS Nakliyat (7/24 yüklemeli)
  "EG7JfSdi0oGLwdKjfyCW8K", // Erollar Lojistik nakliye grubu
  "Jrjkq2whcf6DVBv7diSRAK", // Yük veren + taşıyıcı grubu
  "BpmY8jsJPac9bMlr67Ej9B", // Nakliyeciler grubu (Instagram)
  "FjoWC9D6JC1A9yFQzxd6qa", // Türkiye geneli açık tır + tenteli grubu
  "ERogKJRbHnD7JubXkUi060", // Tenteli yükleme ilanında paylaşılan grup
  "EAs6xxu99SK5qK9cr8z5ZZ", // MKT Grup Ankara nakliye
  "DxjOjiJ29rkAsHKbNCIjXB", // Nakliyeciler WhatsApp iş paylaşım
  "BTctNSSrBhjCr1eWiInnTI", // Nakliyeciler sitesi yük grubu
  "CzYEyiDS0mb9oY9AGwnee4", // Yük paylaşım grubu (Kocaeli/Sapanca)
  "CCEtde41wrOAcyEHmIQCL6", // Güncel yük ve araç paylaşımları 3
  "FUvsy6gyslIEgVa77p6IQi", // Balıkesir/İstanbul lojistik yük grubu
  "ImRUbaf18HqDLOE7zPQF8V", // Asilhan Nakliyat yük paylaşım
];

export async function bilinenDavetleriYaz(): Promise<void> {
  // Ayarlar her açılışta ~26 davet × birkaç sorgu yapıyordu: liste değişmedikçe bir kez.
  const IMZA_ANAHTAR = "bilinen_davetler_imza";
  const imza = BILINEN_DAVETLER.join(",");
  const onceki = await prisma.ayar.findUnique({ where: { anahtar: IMZA_ANAHTAR } });
  if (onceki?.deger === imza) return;
  for (const kod of BILINEN_DAVETLER) {
    await whatsappDavetiniKaydet(kod, "Açık davet").catch(() => null);
  }
  await prisma.ayar.upsert({
    where: { anahtar: IMZA_ANAHTAR },
    update: { deger: imza },
    create: { anahtar: IMZA_ANAHTAR, deger: imza },
  });
}

/**
 * Günlük katılım kotası. Grup girişleri okuyucuda 30 dk arayla denenir
 * (gün içine yayılır); WhatsApp hız sınırı uyarısı gelirse o gün
 * katılım durur (katilimiBugunDurdur). Kanal takibi daha az riskli.
 */
const KATILIM = {
  grup: { anahtar: hatAnahtari("whatsapp_katilim_sayac"), gunluk: 12 }, // 24 her gün hız sınırına takılıyordu
  kanal: { anahtar: hatAnahtari("whatsapp_kanal_takip_sayac"), gunluk: 25 },
} as const;

export const KATILIM_GUNLUK = { grup: KATILIM.grup.gunluk, kanal: KATILIM.kanal.gunluk };

/** WhatsApp "çok hızlı / sınır" yanıtı mı (dolu grup hatası olan resource-limit buraya GİRMEZ). */
export function hizSiniriHatasiMi(mesaj: string): boolean {
  return /rate[-_\s]?overlimit|over[-_\s]?limit|rate[-_\s]?limit|\b429\b|too\s+many|try\s+again\s+later/i.test(
    mesaj
  );
}

/** Hız sınırında katılım 8 saat durur (önce bütün TR günü duruyordu: gece 00:04'te gelen tek uyarı
 * ertesi günü de kapatıyor, iki gün hiç gruba girilmiyordu). Günün sayacı korunur. */
const HIZ_SINIRI_MOLA_MS = 8 * 3600e3;
export async function katilimiBugunDurdur(tip: WhatsappLinkTip = "grup", molaMs = HIZ_SINIRI_MOLA_MS): Promise<void> {
  const { anahtar } = KATILIM[tip];
  const kayit = await prisma.ayar.findUnique({ where: { anahtar } });
  let adet = 0;
  try {
    const j = JSON.parse(kayit?.deger ?? "{}") as { gun?: string; adet?: number };
    if (j.gun === bugunTr()) adet = j.adet ?? 0;
  } catch {
    /* boş */
  }
  const deger = JSON.stringify({ gun: bugunTr(), adet, molaBitis: Date.now() + molaMs });
  await prisma.ayar.upsert({ where: { anahtar }, update: { deger }, create: { anahtar, deger } });
}

function bugunTr(): string {
  return new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export async function katilimHakkiVarMi(tip: WhatsappLinkTip = "grup"): Promise<boolean> {
  const { anahtar, gunluk } = KATILIM[tip];
  // Gece yarısı sayaç sıfırlanınca birikmiş davetler art arda deneniyor ve WhatsApp
  // hız sınırı (rate-overlimit) 30.11 ve 01.12'de 00:0x'te tetiklendi → gece grup girişi yok
  if (tip === "grup") {
    const saat = Number(
      new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Europe/Istanbul" }).format(new Date())
    );
    if (saat < 7) return false;
  }
  const isinma = await numaraIsinmasi();
  if (isinma.bekle) return false;
  const sinir = Math.min(gunluk, tip === "grup" ? isinma.grup : isinma.kanal);
  const kayit = await prisma.ayar.findUnique({ where: { anahtar } });
  if (!kayit) return true;
  try {
    const j = JSON.parse(kayit.deger) as { gun?: string; adet?: number; molaBitis?: number; son?: number };
    if (j.molaBitis && Date.now() < j.molaBitis) return false;
    // Isınmada iki katılım arası bekleme (art arda giriş WhatsApp'ın en çok yakaladığı şey)
    if (isinma.araMs && j.son && Date.now() - j.son < isinma.araMs) return false;
    if (j.gun !== bugunTr()) return true;
    return (j.adet ?? 0) < sinir;
  } catch {
    return true;
  }
}

/**
 * Yeni numara ısınması (04.12.2026: eski numara otomatik yazınca kısıtlandı, yeni numara takıldı).
 * Numara ilk bağlandığında WA_NUMARA kaydı açılır; ilk 6 saat hiç katılım yok, sonra kademeli artar.
 */
export const WA_NUMARA = hatAnahtari("wa_numara");
export async function numaraIsinmasi(): Promise<{ bekle: boolean; grup: number; kanal: number; araMs: number }> {
  const k = await prisma.ayar.findUnique({ where: { anahtar: WA_NUMARA } });
  let bas = 0;
  try {
    bas = k ? Number((JSON.parse(k.deger) as { baslangic?: number }).baslangic) || 0 : 0;
  } catch {
    bas = 0;
  }
  // Kısıt (403) sonrası yeniden ısınma: 72 saat hiç katılım yok, sonraki 4 gün günde 3, 3 saat arayla
  const kisit = await sonKisitZamani();
  if (kisit) {
    const kSaat = (Date.now() - kisit) / 3600000;
    if (kSaat < 72) return { bekle: true, grup: 0, kanal: 0, araMs: 0 };
    if (kSaat < 168) return { bekle: false, grup: 3, kanal: 2, araMs: 180 * 60000 };
  }
  if (!bas) return { bekle: false, grup: 8, kanal: 5, araMs: 40 * 60000 };
  const saat = (Date.now() - bas) / 3600000;
  if (saat < 6) return { bekle: true, grup: 0, kanal: 0, araMs: 0 };
  if (saat < 24) return { bekle: false, grup: 3, kanal: 3, araMs: 75 * 60000 };
  // 05.12: kullanıcı isteği — elle katılım yerine program girsin, daha hızlı (hız sınırı gelirse o gün durur)
  if (saat < 72) return { bekle: false, grup: 12, kanal: 10, araMs: 20 * 60000 };
  if (saat < 168) return { bekle: false, grup: 12, kanal: 15, araMs: 15 * 60000 };
  // 12.12: ısınma bitince sınır tamamen kalkıyordu → 2 saatte 7 giriş, numara kısıtlandı (403). Kalıcı sınır.
  return { bekle: false, grup: 8, kanal: 5, araMs: 40 * 60000 };
}

/** WhatsApp numarayı kısıtladığında (403) zamanı tutulur; ısınma buna göre yeniden başlar. */
export const WA_SON_KISIT = hatAnahtari("wa_son_kisit");
export async function sonKisitZamani(): Promise<number> {
  const k = await prisma.ayar.findUnique({ where: { anahtar: WA_SON_KISIT } });
  return k ? Number(k.deger) || 0 : 0;
}
export async function kisitKaydet(): Promise<void> {
  const deger = String(Date.now());
  await prisma.ayar.upsert({ where: { anahtar: WA_SON_KISIT }, update: { deger }, create: { anahtar: WA_SON_KISIT, deger } });
}

/** Numara son 14 günde değiştiyse true (DB'deki "takipte" kayıtları eski numaraya ait olabilir). */
export async function yeniNumaraMi(): Promise<boolean> {
  const k = await prisma.ayar.findUnique({ where: { anahtar: WA_NUMARA } });
  try {
    const bas = k ? Number((JSON.parse(k.deger) as { baslangic?: number }).baslangic) || 0 : 0;
    return bas > 0 && Date.now() - bas < 14 * 86400000;
  } catch {
    return false;
  }
}

/** Bağlanınca çağrılır: numara değiştiyse ısınmayı baştan başlatır. true = yeni numara. */
export async function numaraKaydet(id: string): Promise<boolean> {
  const no = id.split(":")[0].split("@")[0];
  if (!no) return false;
  const k = await prisma.ayar.findUnique({ where: { anahtar: WA_NUMARA } });
  let eski = "";
  try {
    eski = k ? String((JSON.parse(k.deger) as { no?: string }).no || "") : "";
  } catch {
    eski = "";
  }
  if (eski === no) return false;
  const deger = JSON.stringify({ no, baslangic: Date.now() });
  await prisma.ayar.upsert({ where: { anahtar: WA_NUMARA }, update: { deger }, create: { anahtar: WA_NUMARA, deger } });
  return true;
}

export async function katilimHakkiKullan(tip: WhatsappLinkTip = "grup"): Promise<void> {
  const KATILIM_ANAHTAR = KATILIM[tip].anahtar;
  const gun = bugunTr();
  const kayit = await prisma.ayar.findUnique({ where: { anahtar: KATILIM_ANAHTAR } });
  let adet = 0;
  let molaBitis: number | undefined;
  if (kayit) {
    try {
      const j = JSON.parse(kayit.deger) as { gun?: string; adet?: number; molaBitis?: number };
      if (j.gun === gun) adet = j.adet ?? 0;
      // Hız sınırı molası katılım sayılırken silinmesin
      if (j.molaBitis && j.molaBitis > Date.now()) molaBitis = j.molaBitis;
    } catch {
      adet = 0;
    }
  }
  const deger = JSON.stringify({ gun, adet: adet + 1, son: Date.now(), ...(molaBitis ? { molaBitis } : {}) });
  await prisma.ayar.upsert({
    where: { anahtar: KATILIM_ANAHTAR },
    update: { deger },
    create: { anahtar: KATILIM_ANAHTAR, deger },
  });
}

/** Kullanıcının elle verdiği linkler: ad kontrolüne takılmadan girilir. */
export const ELLE_ONCELIK = 100;

export async function siradakiDavet(): Promise<{ id: number; kod: string; elle: boolean; oncelik: number; sonHata: string | null } | null> {
  const adaylar = await prisma.ilanKaynagi.findMany({
    where: {
      tur: WHATSAPP_GRUP,
      durum: "ADAY",
      hedef: { startsWith: "https://chat.whatsapp.com/" },
      NOT: { hedef: { startsWith: "https://chat.whatsapp.com/0029" } },
    },
    orderBy: [{ oncelik: "desc" }, { id: "asc" }],
    select: { id: true, hedef: true, oncelik: true, ad: true, sonHata: true },
    take: 1000,
  });
  // Başka hattın şu an denediği davet atlanır (davetSahiplen)
  const simdi = Date.now();
  const bos = adaylar.filter((a) => !davetSahiplikTaze(a.sonHata, simdi));
  // Elle eklenen önce; sonra adında Ankara–İstanbul hattı (Ankara, Bolu, Gerede, Düzce, Sakarya, Gebze, Kocaeli, İstanbul) geçen gruplar öne
  const puan = (a: { oncelik: number; ad: string }) =>
    (a.oncelik ?? 0) >= ELLE_ONCELIK ? 1000 + a.oncelik : (a.oncelik ?? 0) + (HAT_GRUP_ADI.test(sadelestir(a.ad)) ? 40 : 0);
  const aday = bos.sort((x, y) => puan(y) - puan(x))[0];
  if (!aday) return null;
  const kod = aday.hedef.replace(/\/+$/, "").split("/").pop()?.split("?")[0] || "";
  if (!kod) return null;
  return { id: aday.id, kod, elle: (aday.oncelik ?? 0) >= ELLE_ONCELIK, oncelik: aday.oncelik ?? 0, sonHata: aday.sonHata };
}

/**
 * Daveti bu hat için atomik sahiplenir (karşılaştır-ve-yaz: sonHata okunduğu gibiyse).
 * İki hat aynı daveti seçerse yalnız biri kazanır. Dönüş: yazılan işaret ya da null (kaybedildi).
 */
export async function davetSahiplen(id: number, okunanSonHata: string | null): Promise<string | null> {
  const isaret = davetSahiplikNotu(WA_HAT);
  const r = await prisma.ilanKaynagi.updateMany({
    where: { id, durum: "ADAY", sonHata: okunanSonHata },
    data: { sonHata: isaret },
  });
  return r.count === 1 ? isaret : null;
}

/** Geçici hatada (hız sınırı, zaman aşımı) davet sırada kalsın: işaret eski nota geri döner. */
export async function davetBirak(id: number, isaret: string, eskiSonHata: string | null): Promise<void> {
  await prisma.ilanKaynagi.updateMany({
    where: { id, durum: "ADAY", sonHata: isaret },
    data: { sonHata: eskiSonHata },
  });
}

/**
 * Öbür hat üye olduğu için kapatılan davetler: o grup artık hiçbir hattın listesinde yoksa
 * (hat öldü / gruptan çıkıldı) davet yeniden ADAY olur. uyeOlunanlar = bu hat + diğer hatlar.
 */
export async function digerHatDavetleriniAc(uyeOlunanlar: Set<string>): Promise<number> {
  const satirlar = await prisma.ilanKaynagi.findMany({
    where: { tur: WHATSAPP_GRUP, durum: "PASIF", sonHata: { startsWith: DIGER_HAT_UYE_NOTU } },
    select: { id: true, sonHata: true },
    take: 500,
  });
  const acilacak = satirlar
    .filter((s) => {
      const jid = digerHatUyeNotuJid(s.sonHata);
      return jid !== null && !uyeOlunanlar.has(jid);
    })
    .map((s) => s.id);
  if (acilacak.length === 0) return 0;
  const r = await prisma.ilanKaynagi.updateMany({
    where: { id: { in: acilacak }, durum: "PASIF" },
    data: { durum: "ADAY", aktif: false, sonHata: "Sırada — diğer hattın üyeliği bitti" },
  });
  return r.count;
}

export const DOLU_NOTU = "Grup dolu";
/** Dolu gruba bu kadar sonra yeniden bakılır (biri çıkınca yer açılır). */
const DOLU_TEKRAR_MS = 12 * 60 * 60 * 1000;
/** Grup eşitlemesi başına (30 dk) en çok bu kadar dolu grup yeniden sıraya girer. */
const DOLU_TUR_EN_COK = 3;

export function doluGrupNotu(simdi = new Date()): string {
  return `${DOLU_NOTU} (1024 üye) — tekrar denenecek · ${simdi.toISOString()}`;
}

/** Dolu olduğu için girilemeyen davet yeniden denensin mi? (yük grubu + son denemeden 12 saat geçmiş) */
export function doluTekrarDenensinMi(d: { ad: string; oncelik: number; sonHata: string | null }, simdi = Date.now()): boolean {
  if (!d.sonHata?.startsWith(DOLU_NOTU)) return false;
  if (d.oncelik < ELLE_ONCELIK && (!yukGrubuAdiMi(d.ad) || girilmeyecekGrupAdiMi(d.ad))) return false;
  const son = Date.parse(d.sonHata.split("· ")[1] ?? "");
  return !Number.isFinite(son) || simdi - son >= DOLU_TEKRAR_MS;
}

/**
 * Dolu gruplar kalıcı kapanıyordu; ANKARA NET (335 yük), İNEGÖL KAPI ÖNÜ (303) gibi en verimliler
 * hep dolu olduğundan bir daha hiç denenmedi. Artık yer açıldı mı diye düzenli bakılır.
 */
export async function doluDavetleriAc(simdi = Date.now()): Promise<number> {
  const satirlar = await prisma.ilanKaynagi.findMany({
    where: { tur: WHATSAPP_GRUP, durum: "PASIF", sonHata: { startsWith: DOLU_NOTU }, hedef: { startsWith: "https://chat.whatsapp.com/" } },
    select: { id: true, ad: true, oncelik: true, sonHata: true },
    orderBy: [{ oncelik: "desc" }, { id: "asc" }],
    take: 500,
  });
  const acilacak = satirlar.filter((s) => doluTekrarDenensinMi(s, simdi)).slice(0, DOLU_TUR_EN_COK).map((s) => s.id);
  if (acilacak.length === 0) return 0;
  const r = await prisma.ilanKaynagi.updateMany({
    where: { id: { in: acilacak }, durum: "PASIF" },
    data: { durum: "ADAY", aktif: false, sonHata: "Sırada — doluydu, yer açıldı mı bakılacak" },
  });
  return r.count;
}

/** Elle verilen linkle girilen grup daha önce PASIF yapılmışsa (çıkıldı / girilmez) yeniden okunsun. */
export async function elleGirilenGrubuAc(jid: string): Promise<number> {
  const r = await prisma.ilanKaynagi.updateMany({
    where: { tur: WHATSAPP_GRUP, hedef: jid, durum: "PASIF" },
    data: { aktif: true, durum: "AKTIF", sonHata: "Elle yeniden girildi" },
  });
  return r.count;
}

/** Çıkılan grup başka hatta hâlâ üye: kayıt AKTIF kalır (öbür hat okusun), yalnız not düşülür ve sayaç işler. */
export async function waCikildiNotDus(aday: WaCikisAdayi, hat: string): Promise<void> {
  await cikisSayaciArtir();
  await prisma.ilanKaynagi.update({
    where: { id: aday.id },
    data: { sonHata: `Çıkıldı (hat ${hat || "1"}), diğer hat üye: ${aday.sebep ?? "verimsiz"}`.slice(0, 300) },
  });
}

const HAT_GRUP_ADI = /(^|\s)(ankara|ostim|sincan|kirikkale|bolu|gerede|duzce|sakarya|adapazari|hendek|gebze|kocaeli|izmit|dilovasi|tuzla|pendik|istanbul|anadolu yakasi)(\s|$)/;

export async function siradakiKanalDavet(): Promise<{ id: number; kod: string; elle: boolean } | null> {
  const aday = await prisma.ilanKaynagi.findFirst({
    where: {
      tur: WHATSAPP_GRUP,
      durum: "ADAY",
      OR: [
        { hedef: { contains: "whatsapp.com/channel/" } },
        { hedef: { startsWith: "https://chat.whatsapp.com/0029" } },
      ],
    },
    orderBy: [{ oncelik: "desc" }, { id: "asc" }],
    select: { id: true, hedef: true, oncelik: true },
  });
  if (!aday) return null;
  const kod = aday.hedef.replace(/\/+$/, "").split("/").pop()?.split("?")[0] || "";
  if (!kod) return null;
  return { id: aday.id, kod, elle: (aday.oncelik ?? 0) >= ELLE_ONCELIK };
}

/** Yanlışlıkla grup daveti diye yazılmış kanal kodlarını kanal sırasına alır. */
export async function yanlisKanalDavetleriniDuzelt(): Promise<number> {
  const yanlis = await prisma.ilanKaynagi.findMany({
    where: {
      tur: WHATSAPP_GRUP,
      durum: "ADAY",
      hedef: { startsWith: "https://chat.whatsapp.com/0029" },
    },
    select: { id: true, hedef: true },
  });
  let adet = 0;
  for (const y of yanlis) {
    const kod = y.hedef.replace(/\/+$/, "").split("/").pop()?.split("?")[0] || "";
    if (!kod) continue;
    try {
      await prisma.ilanKaynagi.update({
        where: { id: y.id },
        data: {
          hedef: whatsappKanalUrl(kod),
          ad: `WA kanal ${kod.slice(0, 10)}`,
          sonHata: "Sırada — kanal takibi",
        },
      });
      adet += 1;
    } catch {
      /* aynı kanal URL'si zaten varsa unique */
    }
  }
  return adet;
}

export async function davetKapat(id: number, ad: string, not: string): Promise<void> {
  await prisma.ilanKaynagi.update({
    where: { id },
    data: {
      durum: "PASIF",
      aktif: false,
      ad: (ad || "WA davet").slice(0, 120),
      sonHata: not.slice(0, 300),
    },
  });
}

/** Takip edilen WhatsApp kanalı (ilan duyurusu); panelden kapatılmışsa yeniden açmaz (0 döner). */
export async function whatsappKanaliKaydet(
  jid: string,
  ad?: string | null
): Promise<number> {
  const isim = (ad || "").trim().slice(0, 120) || "WhatsApp kanalı";
  const mevcut = await prisma.ilanKaynagi.findUnique({
    where: { tur_hedef: { tur: WHATSAPP_GRUP, hedef: jid } },
    select: { id: true, aktif: true, durum: true },
  });
  if (mevcut && mevcut.durum === "PASIF") {
    // Takipten çıkılan kanal, çıkış sırasında gelen güncelleme olayıyla yeniden açılmasın
    return 0;
  }
  const satir = await prisma.ilanKaynagi.upsert({
    where: { tur_hedef: { tur: WHATSAPP_GRUP, hedef: jid } },
    update: isim !== "WhatsApp kanalı" ? { ad: isim } : {},
    create: {
      tur: WHATSAPP_GRUP,
      hedef: jid,
      ad: isim,
      aktif: true,
      durum: "AKTIF",
    },
    select: { id: true },
  });
  return satir.id;
}

/** Davet linkini ADAY olarak yazar; sanal numara uygunsa kendisi girer. */
export async function whatsappDavetiniKaydet(
  kod: string,
  hasatKaynak: string,
  tip: WhatsappLinkTip = kanalKoduMu(kod) ? "kanal" : "grup",
  /** Elle eklenen linkler hasattan önce girilsin diye yüksek verilir. */
  oncelikZorla?: number
): Promise<"yeni" | "mevcut"> {
  const hedef = tip === "kanal" ? whatsappKanalUrl(kod) : whatsappDavetUrl(kod);
  const varOlan = await prisma.ilanKaynagi.findUnique({
    where: { tur_hedef: { tur: WHATSAPP_GRUP, hedef } },
    select: { id: true, durum: true, oncelik: true },
  });
  if (varOlan) {
    if (
      oncelikZorla &&
      oncelikZorla >= ELLE_ONCELIK &&
      (varOlan.durum === "ADAY" || varOlan.durum === "PASIF")
    ) {
      await prisma.ilanKaynagi.update({
        where: { id: varOlan.id },
        data: {
          durum: "ADAY",
          aktif: false,
          oncelik: oncelikZorla,
          hasatKaynak: hasatKaynak.slice(0, 120),
          sonHata: "Sırada — elle eklendi (öncelikli)",
        },
      });
    }
    return "mevcut";
  }
  await prisma.ilanKaynagi.create({
    data: {
      tur: WHATSAPP_GRUP,
      hedef,
      ad: tip === "kanal" ? `WA kanal ${kod.slice(0, 10)}` : `WA davet ${kod.slice(0, 10)}`,
      aktif: false,
      durum: "ADAY",
      oncelik: oncelikZorla ?? (tip === "kanal" ? 14 : 12),
      hasatKaynak: hasatKaynak.slice(0, 120),
      sonHata:
        tip === "kanal"
          ? "Sırada — kanal takibi"
          : `Sırada — numara günde en fazla ${KATILIM_GUNLUK.grup} gruba kendi girer`,
    },
  });
  return "yeni";
}

/** Mesajdaki chat.whatsapp.com linklerini ADAY havuzuna yazar (kartopu). */
export async function whatsappDavetleriniHasatEt(
  metin: string,
  hasatKaynak: string
): Promise<{ yeni: number; mevcut: number }> {
  const rapor = { yeni: 0, mevcut: 0 };
  for (const l of whatsappLinkleri(metin)) {
    try {
      const s = await whatsappDavetiniKaydet(l.kod, hasatKaynak, l.tip);
      rapor[s] += 1;
    } catch {
      /* unique yarışı */
    }
  }
  return rapor;
}

/** Eski Telegram hasadındaki wa: satırlarını WhatsApp ADAY'a taşır. */
export async function eskiWhatsappHasatiniTasi(): Promise<number> {
  const eski = await prisma.ilanKaynagi.findMany({
    where: { tur: "TELEGRAM_UYE", hedef: { startsWith: "wa:" } },
    select: { id: true, hedef: true, hasatKaynak: true },
  });
  let tasinan = 0;
  for (const e of eski) {
    const kod = e.hedef.slice(3);
    if (kod) {
      await whatsappDavetiniKaydet(kod, e.hasatKaynak || "eski Telegram hasadı");
      tasinan += 1;
    }
    await prisma.ilanKaynagi.delete({ where: { id: e.id } }).catch(() => null);
  }
  return tasinan;
}

export type WhatsappDavetAdayi = {
  id: number;
  ad: string;
  hedef: string;
  hasatKaynak: string | null;
};

export async function whatsappDavetAdaylari(): Promise<WhatsappDavetAdayi[]> {
  return prisma.ilanKaynagi.findMany({
    where: { tur: WHATSAPP_GRUP, durum: "ADAY" },
    orderBy: [{ oncelik: "desc" }, { id: "desc" }],
    take: 40,
    select: { id: true, ad: true, hedef: true, hasatKaynak: true },
  });
}

/** Takipteki (aktif) WhatsApp grupları: jid → kaynak id. */
export async function aktifWhatsappGruplari(): Promise<Map<string, number>> {
  const satirlar = await prisma.ilanKaynagi.findMany({
    where: { tur: WHATSAPP_GRUP, aktif: true, durum: "AKTIF" },
    select: { id: true, hedef: true },
  });
  return new Map(satirlar.map((s) => [s.hedef, s.id]));
}

/** Bağlantı açık: tarama nabzı. Mesaj gelmese de sonTarama dolar. */
export async function whatsappTaramaIsaretle(ids: number[]): Promise<void> {
  const temiz = [...new Set(ids.filter((id) => id > 0))];
  if (temiz.length === 0) return;
  await prisma.ilanKaynagi.updateMany({
    where: { id: { in: temiz } },
    data: { sonTarama: new Date() },
  });
}

type ContextBilgi = {
  quotedMessage?: MesajIcerik | null;
  participant?: string | null;
  stanzaId?: string | null;
};

export type MesajIcerik = {
  conversation?: string | null;
  extendedTextMessage?: { text?: string | null; contextInfo?: ContextBilgi | null } | null;
  imageMessage?: { caption?: string | null; contextInfo?: ContextBilgi | null; fileSha256?: Uint8Array | null } | null;
  videoMessage?: { caption?: string | null; contextInfo?: ContextBilgi | null } | null;
  documentMessage?: { caption?: string | null; contextInfo?: ContextBilgi | null; fileSha256?: Uint8Array | null } | null;
  buttonsMessage?: { contentText?: string | null } | null;
  contactMessage?: { displayName?: string | null; vcard?: string | null; contextInfo?: ContextBilgi | null } | null;
  contactsArrayMessage?: {
    contacts?: { displayName?: string | null; vcard?: string | null }[] | null;
    contextInfo?: ContextBilgi | null;
  } | null;
  groupInviteMessage?: { inviteCode?: string | null; groupName?: string | null; caption?: string | null } | null;
  locationMessage?: { name?: string | null; address?: string | null; comment?: string | null } | null;
  liveLocationMessage?: { caption?: string | null } | null;
  documentWithCaptionMessage?: { message?: MesajIcerik | null } | null;
  ephemeralMessage?: { message?: MesajIcerik | null } | null;
  viewOnceMessage?: { message?: MesajIcerik | null } | null;
  viewOnceMessageV2?: { message?: MesajIcerik | null } | null;
  viewOnceMessageV2Extension?: { message?: MesajIcerik | null } | null;
  editedMessage?: { message?: MesajIcerik | null } | null;
  protocolMessage?: { editedMessage?: MesajIcerik | null } | null;
  commentMessage?: { message?: MesajIcerik | null } | null;
  groupStatusMessage?: { message?: MesajIcerik | null } | null;
  groupMentionedMessage?: { message?: MesajIcerik | null } | null;
  botForwardedMessage?: { message?: MesajIcerik | null } | null;
  associatedChildMessage?: { message?: MesajIcerik | null } | null;
  groupStatusMessageV2?: { message?: MesajIcerik | null } | null;
  templateMessage?: {
    hydratedTemplate?: { hydratedContentText?: string | null } | null;
    hydratedFourRowTemplate?: { hydratedContentText?: string | null } | null;
  } | null;
  highlyStructuredMessage?: {
    hydratedHsm?: { hydratedContentText?: string | null } | null;
  } | null;
  interactiveMessage?: {
    body?: { text?: string | null } | null;
    header?: { title?: string | null; subtitle?: string | null } | null;
  } | null;
  listMessage?: { description?: string | null; title?: string | null } | null;
};

function vcardTelefonCikar(vcard?: string | null, ad?: string | null): string | null {
  if (!vcard) return null;
  const temiz = vcard.replace(/waid=(\+?\d+)/gi, " $1 ");
  const teller = cepTelefonlariCikar(temiz);
  if (teller.length === 0) return null;
  const etiket = teller.join(" - ");
  return ad ? `${ad} İrtibat: ${etiket}` : `İrtibat: ${etiket}`;
}

function jidKok(jid?: string | null): string {
  if (!jid) return "";
  return jid.split("@")[0].split(":")[0].split("_")[0];
}

/** Metin, düzenlenmiş mesaj, alıntı yanıtı, vCard kartvizit, grup davet kartı veya fotoğraf/video/belge açıklaması. */
export function whatsappMetni(
  m: MesajIcerik | null | undefined,
  alintiDerinlik = 0,
  gonderenJid?: string | null
): string | null {
  if (!m) return null;
  const ic =
    m.ephemeralMessage?.message ||
    m.viewOnceMessage?.message ||
    m.viewOnceMessageV2?.message ||
    m.viewOnceMessageV2Extension?.message ||
    m.editedMessage?.message ||
    m.protocolMessage?.editedMessage ||
    m.commentMessage?.message ||
    m.groupStatusMessage?.message ||
    m.groupMentionedMessage?.message ||
    m.botForwardedMessage?.message ||
    m.documentWithCaptionMessage?.message ||
    m.associatedChildMessage?.message ||
    m.groupStatusMessageV2?.message;
  if (ic) return whatsappMetni(ic, alintiDerinlik, gonderenJid);

  let kartMetin: string | null = null;
  if (m.contactMessage) {
    kartMetin = vcardTelefonCikar(m.contactMessage.vcard, m.contactMessage.displayName);
  } else if (m.contactsArrayMessage?.contacts?.length) {
    kartMetin =
      m.contactsArrayMessage.contacts
        .map((c) => vcardTelefonCikar(c.vcard, c.displayName))
        .filter(Boolean)
        .join("\n") || null;
  } else if (m.groupInviteMessage?.inviteCode) {
    const davetLink = `https://chat.whatsapp.com/${m.groupInviteMessage.inviteCode}`;
    kartMetin = [m.groupInviteMessage.groupName, m.groupInviteMessage.caption, davetLink]
      .filter(Boolean)
      .join(" ");
  } else if (m.locationMessage) {
    kartMetin =
      [m.locationMessage.name, m.locationMessage.address, m.locationMessage.comment]
        .filter(Boolean)
        .join(" ") || null;
  }

  const metin =
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.documentMessage?.caption ||
    m.liveLocationMessage?.caption ||
    m.buttonsMessage?.contentText ||
    m.templateMessage?.hydratedTemplate?.hydratedContentText ||
    m.templateMessage?.hydratedFourRowTemplate?.hydratedContentText ||
    m.highlyStructuredMessage?.hydratedHsm?.hydratedContentText ||
    m.interactiveMessage?.body?.text ||
    m.interactiveMessage?.header?.title ||
    m.listMessage?.description ||
    m.listMessage?.title ||
    kartMetin;

  const anaMetin = metin?.trim() || null;
  if (alintiDerinlik === 0) {
    const ctx =
      m.extendedTextMessage?.contextInfo ||
      m.imageMessage?.contextInfo ||
      m.videoMessage?.contextInfo ||
      m.documentMessage?.contextInfo ||
      m.contactMessage?.contextInfo ||
      m.contactsArrayMessage?.contextInfo;
    const alinti = ctx?.quotedMessage;
    if (alinti) {
      const alintiMetin = whatsappMetni(alinti, 1);
      if (alintiMetin && (!anaMetin || anaMetin.length < 240 || new Set(illeriBul(anaMetin)).size < 2)) {
        const ayniKisi =
          !ctx?.participant ||
          !gonderenJid ||
          jidKok(ctx.participant) === jidKok(gonderenJid);
        const guncellemeSinyali =
          Boolean(anaMetin && cepTelefonlariCikar(anaMetin).length > 0) ||
          /\b(guncel\w*|kaldi|yukleme\w*|acil|irtibat|numara|iletisim)\b/.test(sadelestir(anaMetin || ""));
        // Farklı bir şoförün "Fiyat nedir / kaç ton?" sorusu komisyoncunun ilanına kendi numarasını yapıştırmasın!
        if (ayniKisi || guncellemeSinyali) {
          const alintiSahibiTel =
            !ayniKisi && ctx?.participant ? gonderenTelefonu({ participant: ctx.participant }) : null;
          const birlesik = anaMetin ? `${alintiMetin}\n${anaMetin}` : alintiMetin;
          if (alintiSahibiTel && cepTelefonlariCikar(birlesik).length === 0) {
            return `${birlesik}\nPaylasan: ${alintiSahibiTel}`;
          }
          return birlesik;
        }
      }
    }
  }
  return anaMetin;
}

/**
 * Gönderenin numarası (05xxxxxxxxx veya kurumsal sabit/0850).
 * @s.whatsapp.net, @hosted, @c.us ve _agent soneklerini destekler.
 */
export function gonderenTelefonu(key: {
  participant?: string | null;
  participantAlt?: string | null;
}): string | null {
  for (const jid of [key.participantAlt, key.participant]) {
    if (!jid || (!jid.endsWith("@s.whatsapp.net") && !jid.endsWith("@hosted") && !jid.endsWith("@c.us"))) {
      continue;
    }
    const rakam = jidKok(jid).replace(/\D/g, "");
    const norm = cepTelefonNormalize(rakam);
    if (norm) return norm;
  }
  return null;
}

// --- Yurt dışı / kamyonet ağırlıklı gruplardan çıkış ---

const YURT_DISI_KALIP =
  /\b(romanya|gurcistan|bulgaristan|azerbaycan|baku|tiflis|poti|batum|rusya|moskova|iran|irak|erbil|suriye|yunanistan|almanya|ukrayna|kazakistan|ozbekistan|turkmenistan|kirgizistan|tacikistan|afganistan|yurt ?disi|uluslararasi)\b/;
const KAMYONET_KALIP =
  /\b(kamyonet|panelvan|panel van|doblo|minivan|pikap|pickup|hafif ticari|kangoo|caddy|fiorino)\b/;
const CIKIS_GUN = 3;
const CIKIS_MIN_MESAJ = 15;
const CIKIS_ORAN = 0.6;
/** Bu kadardan fazla mesajı işe yaradıysa (yeni ilan, dedup veya aday) grup kalır. */
const CIKIS_MAX_YARAR = 2;
const CIKIS_GUNLUK = 8;
/**
 * Adı açıkça yurt dışı olan grup/kanal (İran, Irak, Rusya, Azerbaycan, Özbekistan…):
 * Not: "avrupa" ve "gumruk" yurt içi ("İstanbul Avrupa", "Mersin Gümrük") gruplarda da geçtiği için listede tutulmaz!
 */
const AD_YABANCI =
  /\b(iran|irak|suriye|surye|rusya|ukrayna|moskova|azer|azerbaycan|uzbekiston|ozbekistan|kazakistan|gurcistan|turkmenistan|orta dogu|uluslararasi|yurt ?disi|yurtdisi|international|export|import|bazargan)\b/;
const ARAP_HARF = /[؀-ۿ]/;
/** Adı yabancı olsa da son 3 günde bu kadar ilan çıkardıysa kalır. */
const AD_YABANCI_MAX_YARAR = 5;
const CIKIS_SAYAC = hatAnahtari("whatsapp_cikis_sayac");

export type WaCikisAdayi = { id: number; hedef: string; ad: string; oran: number; mesaj: number; yarar: number; sebep?: string };

/** Girişte ele: adı yurt dışı / Arapça / yabancı bayraklı ya da alakasız (kamyonet, alım satım) grup. */
const AD_HAT_DISI = /(^|\s)(damper\w*|danper\w*|frigo\w*|parca yuk\w*|parsiyel\w*)(\s|$)/;
const AD_TIR_ALTERNATIF = /(^|\s)(tente\w*|tir|tirlar|1360|13 60|acik|kapali)(\s|$)/;

/** Adı yalnız damper / frigo / parça yük diyen grup (tenteli tır seçeneği yazmıyorsa): bizim işimiz değil. */
export function hatDisiGrupAdiMi(ad: string): boolean {
  const sade = sadelestir(ad.replace(/&/g, " "));
  return AD_HAT_DISI.test(sade) && !AD_TIR_ALTERNATIF.test(sade);
}

/** Telefonsuz, "linke tıkla" ilanı atan siteler: mesajları onFiltre.yemIlanMi zaten çöpe atıyor, girmek boşa hak harcar. */
const AD_LINK_SITESI = /(^|\s)(kamyoon|haulika|herisburda|yukvar|yukyolda|seyirgo)(\s|$)/;
export function linkSitesiGrupAdiMi(ad: string): boolean {
  return AD_LINK_SITESI.test(sadelestir(ad));
}

export function girilmeyecekGrupAdiMi(ad: string): string | null {
  const duz = ad.replace(/€/g, "e");
  const sade = sadelestir(duz);
  if (AD_YABANCI.test(sade) || ARAP_HARF.test(duz) || yabanciBayrakVar(duz)) return "Yurt dışı grubu";
  if (alakasizGrupAdiMi(duz)) return "Alakasız grup (kamyonet / alım satım)";
  if (hatDisiGrupAdiMi(duz)) return "Damper / frigo / parça yük grubu";
  if (linkSitesiGrupAdiMi(duz)) return "Telefonsuz link sitesi grubu";
  return null;
}

/**
 * Yalnız GİRİŞTE ele (içinde olunan gruptan çıkarmaz): adı başka araç / iş diyen gruplar günlük giriş hakkını yemesin.
 * 29.12 ölçümü: 16 hakkın bir kısmı "10 TEKER", "LOWBED", "ŞEHİR İÇİ", "ŞOFÖR VE OPERATÖR" gruplarına gitti;
 * bilinen 3016 grup/kanal kaydında bu adları taşıyanlar (şehir içi hariç) hiç yük vermemiş.
 */
const AD_GIRISTE_GEREKSIZ =
  /(^|\s)(lowbed\w*|(6|10|on) ?teker\w*|(40|kirk) ?ayak\w*|sehir ici|hafriyat\w*|kepce\w*|operator\w*|orta asya)(\s|$)/;
const AD_TIR_YA_DA_SEHIRLERARASI = /(^|\s)(tente\w*|tir|tirlar|1360|13 60|acik|kapali|sehirler ?arasi)(\s|$)/;
export function giristeGereksizGrupAdiMi(ad: string): boolean {
  const sade = sadelestir(ad.replace(/&/g, " "));
  return AD_GIRISTE_GEREKSIZ.test(sade) && !AD_TIR_YA_DA_SEHIRLERARASI.test(sade);
}

/** Yöneticinin çıkardığı / kapanan gruplar: takipte AKTIF görünmesin. */
export async function uyelikBitenleriKapat(jidler: string[]): Promise<number> {
  if (jidler.length === 0) return 0;
  const r = await prisma.ilanKaynagi.updateMany({
    where: { tur: WHATSAPP_GRUP, hedef: { in: jidler }, durum: "AKTIF" },
    data: { aktif: false, durum: "PASIF", sonHata: "Üyelik bitti (gruptan çıkarıldık ya da grup kapandı)" },
  });
  return r.count;
}

/** 7 gündür takipte, en az bu kadar mesaj getirdiği halde hiç yük çıkarmayan grup/kanal çıkış adayıdır. */
const VERIMSIZ_GUN = 7;
const VERIMSIZ_MIN_MESAJ = 10;
/** Hiç mesaj gelmeyen (ölü / kopya) grup için bekleme; geçmişte çok yük getirmiş gruba iki hafta tanınır. */
const OLU_GUN = 5;
const GECMISI_IYI_ILAN = 20;
const GECMISI_IYI_GUN = 14;

/**
 * Yük çıkmayan grup mu? (patron 24.12: "bizim güzergahtan yük çıkmayan gruplardan çıksın")
 * uyeGun: gruba BİZİM girdiğimizden beri geçen gün (kaydın yaşı değil; eski numaradan kalma kayıt aylık olabilir).
 */
export function yukCikmayanGrupMu(g: { uyeGun: number; mesaj7: number; yuk7: number; toplamIlan: number }): string | null {
  const iyiGecmis = g.toplamIlan >= GECMISI_IYI_ILAN;
  if (g.mesaj7 >= VERIMSIZ_MIN_MESAJ) {
    return g.uyeGun >= VERIMSIZ_GUN && g.yuk7 <= 1 ? `7 günde ${g.mesaj7} mesaj, yalnız ${g.yuk7} yük` : null;
  }
  // Az konuşan grupta 1 yük bile varsa kalır (21.12: "yanlış gruplardan çıktın")
  if (g.yuk7 > 0) return null;
  const bekle = iyiGecmis ? GECMISI_IYI_GUN : g.mesaj7 === 0 ? OLU_GUN : VERIMSIZ_GUN;
  if (g.uyeGun < bekle) return null;
  return g.mesaj7 === 0 ? `${bekle} gündür hiç yük mesajı yok` : `7 günde ${g.mesaj7} mesaj, hiç yük yok`;
}

function yabanciBayrakVar(metin: string): boolean {
  return (metin.match(/[\u{1F1E6}-\u{1F1FF}]{2}/gu) ?? []).some((b) => b !== "🇹🇷");
}

/**
 * Bölge dışı ağırlıklı grup: 7 günde en az 20 mesaj, yarısından çoğu bizim koridor/bölge dışında
 * (Doğu, Güneydoğu, Antalya…), bölgemizden çıkan ilan ise %8'i geçmiyor → çık, bir daha girme.
 */
const BOLGE_GUN = 7;
const BOLGE_MIN_MESAJ = 20;
const BOLGE_DISI_ORAN = 0.5;
const BOLGE_ICI_MAX_ORAN = 0.08;
const BOLGE_ICI_MAX_ADET = 1;
export function bolgeDisiHataMi(hata: string | null): boolean {
  if (!hata) return false;
  return (
    hata.startsWith("KORIDOR_DISI_ROTA") ||
    hata.startsWith("BOLGE_DISI") ||
    hata.startsWith("JEV_KORIDOR") ||
    hata.startsWith("Koridor") ||
    hata.includes("bölge elemesi")
  );
}
export function bolgeDisiGrupMu(ms: { islendi: boolean; hata: string | null }[]): { disi: number; ici: number } | null {
  if (ms.length < BOLGE_MIN_MESAJ) return null;
  const disi = ms.filter((m) => m.islendi && bolgeDisiHataMi(m.hata)).length;
  const ici = ms.filter((m) => m.islendi && (m.hata === null || m.hata.startsWith("Kayıt adayıydı") || m.hata.startsWith("ROTA_DEDUP"))).length;
  // 21.12.2026 patron: "yanlış gruplardan çıktın" — haftada 6 yük getiren Gelta / 7/24 kanalı, 2 yük getiren
  // Gebze Nakliyeciler oranla çıkılmıştı. Bölge dışı gürültü bedava; bizim yükü getiren grup kalır.
  // Eşik "verimsiz" kuralıyla aynı: 7 günde en çok 1 bölge içi yük → çık.
  if (disi / ms.length >= BOLGE_DISI_ORAN && ici / ms.length <= BOLGE_ICI_MAX_ORAN && ici <= BOLGE_ICI_MAX_ADET) return { disi, ici };
  return null;
}

function yararliHamMesajMi(m: { islendi: boolean; hata: string | null }): boolean {
  if (!m.islendi) return false;
  if (m.hata === null) return true;
  return (
    m.hata.startsWith("Kayıt adayıydı") ||
    m.hata.startsWith("ROTA_DEDUP") ||
    m.hata.includes("ELENDI kaydı")
  );
}

/**
 * Son 3 günde mesajlarının çoğu yurt dışı / kamyonet olan ve neredeyse hiç
 * işe yaramayan WhatsApp grupları. En az 3 gündür takipte olan gruplar.
 */
export async function waCikisAdaylari(): Promise<WaCikisAdayi[]> {
  const bas = new Date(Date.now() - CIKIS_GUN * 86_400_000);
  const girisler = await girisZamanlariOku();
  const kaynaklar = await prisma.ilanKaynagi.findMany({
    where: { tur: WHATSAPP_GRUP, aktif: true, durum: "AKTIF", createdAt: { lte: new Date(Date.now() - 86_400_000) } },
    select: { id: true, hedef: true, ad: true, createdAt: true, bulunanAdet: true },
  });
  const okumaSaglam = await hatOkumasiSaglamMi(kaynaklar.filter((k) => girisler[k.hedef]).map((k) => k.id));
  const adaylar: WaCikisAdayi[] = [];
  for (const k of kaynaklar) {
    if (!k.hedef.includes("@")) continue;
    // Adı zaten "yurt dışı" diyorsa 1 gün / 5 mesaj yeter; diğerleri 3 gün / 15 mesaj
    const adYurtDisi = /\b(yurt ?disi|uluslararasi|international)\b/.test(sadelestir(k.ad));
    const adYabanci = AD_YABANCI.test(sadelestir(k.ad)) || ARAP_HARF.test(k.ad) || alakasizGrupAdiMi(k.ad) || hatDisiGrupAdiMi(k.ad) || linkSitesiGrupAdiMi(k.ad);
    if (!adYurtDisi && !adYabanci && k.createdAt > bas) continue;
    const ms = await prisma.hamMesaj.findMany({
      where: { kaynakId: k.id, createdAt: { gte: bas } },
      select: { metin: true, hata: true, islendi: true },
    });
    if (adYabanci) {
      const yararAd = ms.filter(yararliHamMesajMi).length;
      if (yararAd <= AD_YABANCI_MAX_YARAR) {
        const sebep = `${girilmeyecekGrupAdiMi(k.ad) ?? "Alakasız grup"} — 3 günde ${ms.length} mesaj, ${yararAd} yük`;
        adaylar.push({ id: k.id, hedef: k.hedef, ad: k.ad, oran: 1, mesaj: ms.length, yarar: yararAd, sebep });
      }
      continue;
    }
    // Bölge dışı ağırlıklı (Doğu/Güneydoğu/Antalya…): 7 günlük mesajlara bak
    {
      const ms7 = await prisma.hamMesaj.findMany({
        where: { kaynakId: k.id, createdAt: { gte: new Date(Date.now() - BOLGE_GUN * 86_400_000) } },
        select: { hata: true, islendi: true },
      });
      const b = bolgeDisiGrupMu(ms7);
      if (b) {
        adaylar.push({
          id: k.id, hedef: k.hedef, ad: k.ad, oran: 0.9, mesaj: ms7.length, yarar: b.ici,
          sebep: `7 günde ${ms7.length} mesajın ${b.disi}'i bölgemiz dışında, bölgemizden yalnız ${b.ici} ilan`,
        });
        continue;
      }
    }
    // Yük çıkmayan grup: çok konuşup yük vermeyen de, hiç konuşmayan da
    {
      const giris = girisler[k.hedef];
      const uyeGun = (Date.now() - Math.max(giris ?? 0, k.createdAt.getTime())) / 86_400_000;
      const bas7 = new Date(Date.now() - VERIMSIZ_GUN * 86_400_000);
      if (uyeGun >= OLU_GUN) {
        const mesaj7 = await prisma.hamMesaj.count({ where: { kaynakId: k.id, createdAt: { gte: bas7 } } });
        // YukIlani 6 saatte arşivlenip siliniyor → başarıyla işlenmiş ham mesajlar sayılır
        const yuk7 =
          mesaj7 === 0
            ? 0
            : await prisma.hamMesaj.count({
                where: {
                  kaynakId: k.id,
                  createdAt: { gte: bas7 },
                  OR: [
                    { islendi: true, hata: null },
                    { hata: { startsWith: "ROTA_DEDUP" } },
                    { hata: { startsWith: "Kayıt adayıydı" } },
                  ],
                },
              });
        // Az mesajlı gruba "ölü" demek için giriş günü bilinmeli ve bu hat son günlerde düzgün okumuş olmalı
        const olcuVar = mesaj7 >= VERIMSIZ_MIN_MESAJ || (giris !== undefined && okumaSaglam);
        const sebep = olcuVar ? yukCikmayanGrupMu({ uyeGun, mesaj7, yuk7, toplamIlan: k.bulunanAdet }) : null;
        if (sebep) {
          adaylar.push({ id: k.id, hedef: k.hedef, ad: k.ad, oran: 0.5, mesaj: mesaj7, yarar: yuk7, sebep });
          continue;
        }
      }
    }
    if (ms.length < (adYurtDisi ? 5 : CIKIS_MIN_MESAJ)) continue;
    const kotu = ms.filter((m) => {
      const s = sadelestir(m.metin);
      const sadeceKamyonet = KAMYONET_KALIP.test(s) && !AGIR_VASITA_KALIP.test(s);
      return YURT_DISI_KALIP.test(s) || yabanciBayrakVar(m.metin) || sadeceKamyonet;
    }).length;
    const yarar = ms.filter(yararliHamMesajMi).length;
    const oran = kotu / ms.length;
    if (oran >= CIKIS_ORAN && yarar <= CIKIS_MAX_YARAR) {
      adaylar.push({ id: k.id, hedef: k.hedef, ad: k.ad, oran, mesaj: ms.length, yarar });
    }
  }
  return adaylar.sort((a, b) => b.oran - a.oran);
}

/** Bugün daha kaç gruptan çıkılabilir. */
export async function waCikisHakki(): Promise<number> {
  const bugun = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" });
  const k = await prisma.ayar.findUnique({ where: { anahtar: CIKIS_SAYAC } });
  try {
    const d = k?.deger ? (JSON.parse(k.deger) as { gun: string; adet: number }) : null;
    return CIKIS_GUNLUK - (d?.gun === bugun ? d.adet : 0);
  } catch {
    return CIKIS_GUNLUK;
  }
}

/** Çıkılan grup pasif olur; davet linki tekrar gelse de girilmez. */
async function cikisSayaciArtir(): Promise<void> {
  const bugun = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" });
  const kalan = await waCikisHakki();
  const deger = JSON.stringify({ gun: bugun, adet: CIKIS_GUNLUK - kalan + 1 });
  await prisma.ayar.upsert({ where: { anahtar: CIKIS_SAYAC }, update: { deger }, create: { anahtar: CIKIS_SAYAC, deger } });
}

export async function waCikildiIsaretle(aday: WaCikisAdayi): Promise<void> {
  await cikisSayaciArtir();
  await prisma.ilanKaynagi.update({
    where: { id: aday.id },
    data: {
      aktif: false,
      durum: "PASIF",
      sonHata: aday.sebep ? `Çıkıldı: ${aday.sebep}` : `Çıkıldı: 3 günde ${aday.mesaj} mesajın %${Math.round(aday.oran * 100)}'i yurt dışı/kamyonet`,
    },
  });
}

/** Üye olmadığımız (eski numaradan kalma) grubu çıkmadan pasif yap: davet gelse de girilmez. */
export async function waGirmeIsaretle(aday: WaCikisAdayi): Promise<void> {
  await prisma.ilanKaynagi.update({
    where: { id: aday.id },
    data: { aktif: false, durum: "PASIF", sonHata: `Girilmez: ${aday.sebep ?? "verimsiz grup"}` },
  });
}

/** "Üyelik bitti" kaydı: biz çıkmadık (eski numaradan kalma ya da çıkarıldık) — yeniden girilebilir. */
export const UYELIK_BITTI = "Üyelik bitti";

/**
 * Davetteki grup bizim bilerek çıktığımız / girmeme kararı verdiğimiz bir grup mu?
 * Eski numaradan kalma ("Üyelik bitti") gruplar engel değildir: en verimli eski gruplar bunlar.
 */
export async function waPasifGrupMu(jid: string): Promise<boolean> {
  const k = await prisma.ilanKaynagi.findUnique({
    where: { tur_hedef: { tur: WHATSAPP_GRUP, hedef: jid } },
    select: { durum: true, sonHata: true },
  });
  return k?.durum === "PASIF" && !(k.sonHata ?? "").startsWith(UYELIK_BITTI);
}

/** Kanal önceliği: son 3 günde ilana dönüşen mesaj sayısı (kaynakId → adet). Verimli kanal her turda okunur. */
export async function kanalVerimleri(kaynakIdler: number[]): Promise<Map<number, number>> {
  if (kaynakIdler.length === 0) return new Map();
  const satir = await prisma.hamMesaj.groupBy({
    by: ["kaynakId"],
    where: {
      kaynakId: { in: kaynakIdler },
      createdAt: { gte: new Date(Date.now() - 3 * 86_400_000) },
      islendi: true,
      OR: [{ hata: null }, { hata: { startsWith: "ROTA_DEDUP" } }, { hata: { startsWith: "Kayıt adayıydı" } }],
    },
    _count: { _all: true },
  });
  return new Map(satir.filter((s) => s.kaynakId != null).map((s) => [s.kaynakId as number, s._count._all]));
}

/** Son 14 günde ilan çıkarmış kanal kayıtları (en verimli önce): yeni numarada takip edilmeyenleri yeniden takip etmek için. */
export async function verimliKanalKayitlari(): Promise<{ id: number; jid: string; ad: string; ilan: number }[]> {
  const kanallar = await prisma.ilanKaynagi.findMany({
    where: { tur: WHATSAPP_GRUP, hedef: { endsWith: "@newsletter" }, durum: "AKTIF" },
    select: { id: true, hedef: true, ad: true },
  });
  if (kanallar.length === 0) return [];
  const satir = await prisma.hamMesaj.groupBy({
    by: ["kaynakId"],
    where: { kaynakId: { in: kanallar.map((k) => k.id) }, createdAt: { gte: new Date(Date.now() - 14 * 86_400_000) }, islendi: true, hata: null },
    _count: { _all: true },
  });
  const say = new Map(satir.map((s) => [s.kaynakId as number, s._count._all]));
  return kanallar
    .map((k) => ({ id: k.id, jid: k.hedef, ad: k.ad, ilan: say.get(k.id) ?? 0 }))
    .filter((k) => k.ilan >= 10)
    .sort((a, b) => b.ilan - a.ilan);
}


/** Bu hattın üye olduğu grupları yazar (diğer hatlar "üyeliği bitti" kararında bunu da sayar). */
export async function hatUyelikYaz(jidler: string[]): Promise<void> {
  const anahtar = hatAnahtari(WA_UYELIK_ANAHTAR);
  const deger = JSON.stringify({ zaman: Date.now(), jidler });
  await prisma.ayar.upsert({ where: { anahtar }, update: { deger }, create: { anahtar, deger } }).catch(() => null);
  await girisZamanlariGuncelle(jidler).catch(() => null);
}

/** Bu hattın gruplara girdiği an (jid → ms). */
export async function girisZamanlariOku(): Promise<Record<string, number>> {
  const k = await prisma.ayar.findUnique({ where: { anahtar: hatAnahtari(WA_GIRIS_ANAHTAR) } });
  try {
    return k?.deger ? (JSON.parse(k.deger) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/** Yeni görülen gruba "şimdi" yazılır, çıkılan silinir; eskilerin günü değişmez. */
export function girisZamanlariBirlestir(eski: Record<string, number>, jidler: string[], simdi: number): Record<string, number> {
  return Object.fromEntries(jidler.map((j) => [j, eski[j] ?? simdi]));
}

async function girisZamanlariGuncelle(jidler: string[]): Promise<void> {
  if (jidler.length === 0) return; // boş liste = okunamadı; günleri sıfırlama
  const eski = await girisZamanlariOku();
  const deger = JSON.stringify(girisZamanlariBirlestir(eski, jidler, Date.now()));
  if (deger === JSON.stringify(eski)) return;
  const anahtar = hatAnahtari(WA_GIRIS_ANAHTAR);
  await prisma.ayar.upsert({ where: { anahtar }, update: { deger }, create: { anahtar, deger } });
}

/** Hat son 5 günün her birinde mesaj okumuş mu? Kopuk kaldıysa gruplar bizim yüzümüzden sessizdir. */
async function hatOkumasiSaglamMi(kaynakIdler: number[]): Promise<boolean> {
  if (kaynakIdler.length === 0) return false;
  const gunler = await Promise.all(
    Array.from({ length: OLU_GUN }, (_, i) =>
      prisma.hamMesaj.count({
        where: {
          kaynakId: { in: kaynakIdler },
          createdAt: { gte: new Date(Date.now() - (i + 1) * 86_400_000), lt: new Date(Date.now() - i * 86_400_000) },
        },
      })
    )
  );
  return gunler.every((n) => n >= 20);
}

/** Diğer hatların son 6 saatte bildirdiği üyelikler (kısıtlı/ölü hattın eski listesi sayılmaz → o gruplara yeniden girilir). */
export async function digerHatUyelikleri(): Promise<Set<string>> {
  const kendi = hatAnahtari(WA_UYELIK_ANAHTAR);
  const satirlar = await prisma.ayar.findMany({ where: { anahtar: { startsWith: WA_UYELIK_ANAHTAR } } });
  const birlesim = new Set<string>();
  for (const s of satirlar) {
    if (s.anahtar === kendi) continue;
    try {
      const j = JSON.parse(s.deger) as { zaman?: number; jidler?: string[] };
      if (!j.zaman || Date.now() - j.zaman > 6 * 3600e3) continue;
      for (const x of j.jidler ?? []) birlesim.add(x);
    } catch {
      /* bozuk kayıt */
    }
  }
  return birlesim;
}


/**
 * Grubun geçmiş verimi (eski numaralardan kalan kayıt): son 14 günde ilan çıkaran mesaj sayısı.
 * bilinen=false → yeni grup, geçmişi yok (girilir, 7 günde verimsizse çıkılır).
 */
export async function waGrupVerimi(jid: string): Promise<{ bilinen: boolean; ilan14: number; yasGun: number }> {
  const k = await prisma.ilanKaynagi.findUnique({
    where: { tur_hedef: { tur: WHATSAPP_GRUP, hedef: jid } },
    select: { id: true, createdAt: true },
  });
  if (!k) return { bilinen: false, ilan14: 0, yasGun: 0 };
  // Pencere grubun SON OKUNDUĞU güne göre: kapanan hattın grupları okunmayınca ilan sayısı
  // kendiliğinden 0'a iner; bu "az yük" değil "bilinmiyor"dur (verimli eski grup reddedilmesin).
  const son = await prisma.hamMesaj.findFirst({
    where: { kaynakId: k.id },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  if (!son) return { bilinen: false, ilan14: 0, yasGun: 0 };
  const bitis = son.createdAt;
  const bas = new Date(bitis.getTime() - 14 * 86_400_000);
  const ilan14 = await prisma.hamMesaj.count({
    where: { kaynakId: k.id, createdAt: { gte: bas, lte: bitis }, islendi: true, hata: null },
  });
  return { bilinen: true, ilan14, yasGun: (bitis.getTime() - k.createdAt.getTime()) / 86_400_000 };
}

/** 13.12 patron: haftada 2'den az yük çıkaran gruba girme / varsa çık. 14 günde en az bu kadar ilan. */
export const WA_MIN_ILAN_14G = 4;
