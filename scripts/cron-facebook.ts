/**
 * Facebook Hibrit Tarayıcı: Ortak Grup Akışı + 3 Katmanlı Akıllı Rotasyon + Otomatik Verimsiz Grup Çıkışı.
 *
 * Her 15 dakikalık turda:
 * 1) Önce Ortak Grup Akışı (`facebook.com/groups/feed/?sorting_setting=CHRONOLOGICAL`) taranır:
 *    üye olunan 500 gruba kadar tüm yeni gönderiler tek sayfa yüklemesiyle anında yakalanır.
 * 2) Ardından Ağırlıklı Akıllı Rotasyon ile 9 grup derinlemesine taranır:
 *    - Son 7 günde çok yük veren gruplar: 3,5-4,5 saatte bir (4 saatten eski gönderi alınmıyor)
 *    - Yeni girilen gruplar: ilk 6 okuma ~90 dk'da bir (deneme)
 *    - Az yük veren: 7-14 saatte bir; hiç vermeyen: günde bir (bkz. fbRotasyon.ts)
 * 3) Verimsiz / alakasız gruplar otomatik ayıklanır:
 *    - Üye olunmayan açık/aday gruplar tarayıcıya dokunmadan DB'de kapatılır.
 *    - Üye olunan verimsiz gruplardan insan hızında (günde en çok 3, >=45 dk arayla) çıkılır.
 */
import { prisma } from "@/lib/prisma";
import { aiTercihleriOku } from "@/lib/ayarlar";
import { gelenKutusunaEkle } from "@/lib/bildirim/gelenKutusu";
import { ankaraIstanbulHattiMi, katilimRedSebebi, koridorBaslikOnceligi } from "@/lib/bolgeler";
import { koridorIlKumesi } from "@/lib/koridor";
import {
  FACEBOOK_GRUP,
  FACEBOOK_ORTAK_HEDEF,
  FB_KESIF_SORGULARI,
  ANADOLU_YAKASI_ADI,
  FbOturumHatasi,
  fbGrubaGuvenliKatil,
  fbGruptanCik,
  fbGruplariAra,
  fbHazirMi,
  fbKilitAl,
  fbGorulmusMu,
  fbOturumAc,
  fbYasOkumaBozukMu,
  gorulenOku,
  gorulenYaz,
  grupGonderileri,
  katilinanGruplar,
  ortakGrupAkisiOku,
} from "@/lib/kaynaklar/facebook";
import {
  fbCikisAdaylari,
  fbGrupAdiKesinCikisSebebi,
  fbGrupVerimGuncelleBellek,
  fbGrupVerimHaritasiOku,
  fbGrupVerimHaritasiYaz,
  fbVerimMiladiGaranti,
  type FbGrupVerim,
} from "@/lib/kaynaklar/fbBudama";
import { fbAdaylariAyir } from "@/lib/kaynaklar/fbZaman";
import { MIN_TEKRAR_MS, fbKatmanHedefi, type FbKatman } from "@/lib/kaynaklar/fbRotasyon";
import { hasatLinkleriniKaydet, linkleriHasatEt } from "@/lib/kaynaklar/linkHasat";
import { mesajlariKuyrugaAl } from "@/lib/kaynaklar/telegramUye";
import { sessizKaynaklar } from "@/lib/kaynaklar/verimsizKaynak";
import {
  alakasizGrupAdiMi,
  whatsappDavetleriniHasatEt,
  yukGrubuAdiMi,
} from "@/lib/kaynaklar/whatsapp";

// Tur başına 14 grup: 72+ grubun her biri ~2 saatte bir yerine ~75 dakikada bir okunur (tur ~8 dk sürer)
// 2026-12-12: hesap 9+ günlük, 4 gündür doğrulama yok → patron isteğiyle 6 → 10 (gece turu FB_TUR_GRUP=4)
const TUR_BASINA_GRUP = Number(process.env.FB_TUR_GRUP) || 10; // 2026-12-03: yeni hesap 15 dk / 12 grup temposunda saatler içinde doğrulamaya düştü → 30 dk / 6 grup
const LISTE_YENILE_MS = 2 * 60 * 60 * 1000;
const KESIF_ARA_MS = 3 * 3600e3;
const AKTIF_ACIK_TAVAN = 30;
// Günde 10 gruba katılım (önce 5'ti); aralık 65 dk kalır — hesap kısıtlanmasın diye daha hızlısı yapılmaz
const FB_GUNLUK_KATILIM = 5;
const FB_KATILIM_ARA_MS = 120 * 60 * 1000;
const FB_GUNLUK_CIKIS = 3;
const FB_CIKIS_ARA_MS = 60 * 60 * 1000;

/** Turda grup okuma hatası (goto zaman aşımı, DB kopması) bu sayıya ulaşınca kalan gruplar bırakılır. */
const TUR_HATA_TAVAN = 2;
const YAS_UYARI_ANAHTAR = "fb_yas_uyari_gun";

const LISTE_ANAHTAR = "fb_grup_liste_zaman";
const UYARI_ANAHTAR = "fb_oturum_uyari_gun";
const KESIF_ZAMAN_ANAHTAR = "fb_kesif_zaman";
const KESIF_SIRA_ANAHTAR = "fb_kesif_sira";
const KATILIM_SAYAC_ANAHTAR = "fb_katilim_sayac";
const CIKIS_SAYAC_ANAHTAR = "fb_cikis_sayac";
/** Grup adını 120 karaktere keser; emojiyi ortasından bölmez (bölünce veritabanı kaydı hata veriyordu). */
function adKirp(ad: string): string {
  return Array.from(ad).slice(0, 120).join("");
}

const KATILIM_MOLA_ANAHTAR = "fb_katilim_mola_bitis";

/** Adı yük grubu gibi görünen ve alakasız/koridor dışı olmayan Facebook grupları. */
export function fbYukGrubuUygunMu(ad: string): boolean {
  if (!ad || ad.trim().length < 4) return false;
  if (alakasizGrupAdiMi(ad)) return false;
  if (katilimRedSebebi(ad)) return false;
  // Sadece boş araç paylaşan şoför gruplarını atla ("Yük ve Boş Araç" ise kalsın)
  if (/bo[şs]\s*ara[çc]/i.test(ad) && !/y[üu]k/i.test(ad)) return false;
  return (
    yukGrubuAdiMi(ad) ||
    /nakliy|y[üu]k|lojistik|t[ıi]r|kamyon|sevkiyat|ta[şs][ıi]ma|garaj|ambar|koop/i.test(ad)
  );
}

function trTarihSaat(): { gun: string; saat: number } {
  const tr = new Date(Date.now() + 3 * 3600e3);
  return {
    gun: tr.toISOString().slice(0, 10),
    saat: tr.getUTCHours(),
  };
}

async function ayarKaydet(anahtar: string, deger: string): Promise<void> {
  await prisma.ayar.upsert({
    where: { anahtar },
    create: { anahtar, deger },
    update: { deger },
  });
}

function sayacCoz(deger: string | null | undefined, bugun: string): { adet: number; sonMs: number } {
  if (!deger) return { adet: 0, sonMs: 0 };
  const [gun, adetHam, sonHam] = deger.split(":");
  const sonMs = Number(sonHam) || 0;
  if (gun !== bugun) return { adet: 0, sonMs };
  return { adet: Number(adetHam) || 0, sonMs };
}

async function listeYenile(sayfa: Parameters<typeof katilinanGruplar>[0]): Promise<void> {
  const son = await prisma.ayar.findUnique({ where: { anahtar: LISTE_ANAHTAR } });
  if (son && Date.now() - Number(son.deger) < LISTE_YENILE_MS && process.env.FB_LISTE_YENILE !== "1") return;
  const gruplar = await katilinanGruplar(sayfa);
  const tumFb = await prisma.ilanKaynagi.findMany({
    where: { tur: FACEBOOK_GRUP, NOT: { hedef: FACEBOOK_ORTAK_HEDEF } },
    select: { hedef: true, aktif: true, durum: true, hasatKaynak: true, sonHata: true },
  });
  const mevcutHarita = new Map(tumFb.map((m) => [m.hedef, m]));

  let yuk = 0;
  for (const g of gruplar) {
    const uygun = fbYukGrubuUygunMu(g.ad);
    const oncelik = 80 + koridorBaslikOnceligi(g.ad) * 15;
    if (uygun) yuk += 1;
    const varOlan = mevcutHarita.get(g.id);
    const cikilmis = varOlan?.hasatKaynak === "FB çıkıldı";
    const istekBekliyordu =
      varOlan?.hasatKaynak === "FB istek gönderildi" ||
      /istek gönderildi|üyelik sorusu|katıl butonu/i.test(varOlan?.sonHata || "");
    const elleDuraklatilmis =
      cikilmis || (varOlan?.durum === "PASIF" && varOlan.aktif === false && !istekBekliyordu);

    await prisma.ilanKaynagi.upsert({
      where: { tur_hedef: { tur: FACEBOOK_GRUP, hedef: g.id } },
      create: {
        tur: FACEBOOK_GRUP,
        hedef: g.id,
        ad: adKirp(g.ad),
        aktif: uygun,
        durum: uygun ? "AKTIF" : "PASIF",
        oncelik,
        sonMesajId: 0,
        hasatKaynak: "FB üye",
      },
      update: elleDuraklatilmis
        ? { ad: adKirp(g.ad) }
        : {
            ad: adKirp(g.ad),
            aktif: uygun,
            durum: uygun ? "AKTIF" : "PASIF",
            oncelik,
            hasatKaynak: "FB üye",
            sonHata: null,
          },
    });
  }

  // Ağ takılmasıyla liste eksik okunursa mevcut üye grupları yanlışlıkla kapatma (%70 güvenlik eşiği)
  const mevcutUyeAdet = tumFb.filter((m) => m.hasatKaynak === "FB üye" && m.aktif).length;
  if (gruplar.length > 0 && gruplar.length >= Math.floor(mevcutUyeAdet * 0.7)) {
    await prisma.ilanKaynagi.updateMany({
      where: {
        tur: FACEBOOK_GRUP,
        NOT: { hedef: FACEBOOK_ORTAK_HEDEF },
        hedef: { notIn: gruplar.map((g) => g.id) },
        hasatKaynak: "FB üye",
      },
      data: { aktif: false, durum: "PASIF" },
    });
  }
  await prisma.ilanKaynagi.updateMany({
    where: {
      tur: FACEBOOK_GRUP,
      NOT: { hedef: FACEBOOK_ORTAK_HEDEF },
      aktif: true,
      durum: "AKTIF",
      hasatKaynak: null,
    },
    data: { hasatKaynak: "FB keşif (herkese açık)" },
  });
  await ayarKaydet(LISTE_ANAHTAR, String(Date.now()));
  console.log(`[facebook] üye grup listesi: ${gruplar.length} grup, yük grubu ${yuk}`);
}

/** Yeni yük gruplarını arar; herkese açıkları doğrudan okur, özel olanları güvenli katılıma yazar. */
async function kesifYap(sayfa: Parameters<typeof fbGruplariAra>[0]): Promise<void> {
  const mevcutSayi = await prisma.ilanKaynagi.count({
    where: { tur: FACEBOOK_GRUP, durum: { in: ["AKTIF", "ADAY"] }, NOT: { hedef: FACEBOOK_ORTAK_HEDEF } },
  });
  const sonKesif = await prisma.ayar.findUnique({ where: { anahtar: KESIF_ZAMAN_ANAHTAR } });
  // Gece hafif turunda (FB_TUR_GRUP küçük) arama/keşif yapma; yalnız okuma
  const geceTuru = Number(process.env.FB_TUR_GRUP) > 0 && Number(process.env.FB_TUR_GRUP) < 6;
  if (geceTuru && mevcutSayi >= 12) return;
  if (
    mevcutSayi >= 12 &&
    sonKesif &&
    Date.now() - Number(sonKesif.deger) < KESIF_ARA_MS &&
    process.env.FB_KESIF_ZORLA !== "1"
  ) {
    return;
  }

  const siraKayit = await prisma.ayar.findUnique({ where: { anahtar: KESIF_SIRA_ANAHTAR } });
  const basSira = Math.max(0, Number(siraKayit?.deger || 0) || 0);
  const sorguAdet = mevcutSayi < 8 ? 3 : 2;
  // Yalnız üye olunmayan herkese açık keşif gruplarını say (üye gruplar açık kotayı tıkamasın!)
  let aktifAcikSayi = await prisma.ilanKaynagi.count({
    where: {
      tur: FACEBOOK_GRUP,
      aktif: true,
      durum: "AKTIF",
      hasatKaynak: "FB keşif (herkese açık)",
    },
  });

  let yeniAcik = 0;
  let yeniAday = 0;
  // Budamanın sonradan çıkacağı gruplar (koridor dışı il, yurt dışı…) baştan aday olmasın
  const koridor = new Set(koridorIlKumesi((await aiTercihleriOku()).koridorIller));

  for (let i = 0; i < sorguAdet; i++) {
    const sorgu = FB_KESIF_SORGULARI[(basSira + i) % FB_KESIF_SORGULARI.length];
    const bulunan = await fbGruplariAra(sayfa, sorgu);
    for (const g of bulunan) {
      if (!fbYukGrubuUygunMu(g.ad)) continue;
      if (fbGrupAdiKesinCikisSebebi(g.ad, koridor)) continue;
      if (g.uyeSayisi !== null && g.uyeSayisi < 150) continue;

      const varOlan = await prisma.ilanKaynagi.findUnique({
        where: { tur_hedef: { tur: FACEBOOK_GRUP, hedef: g.id } },
        select: { id: true },
      });
      if (varOlan) continue;

      const oncelik = Math.min(50, Math.max(5, Math.round((g.uyeSayisi ?? 800) / 1000))) + koridorBaslikOnceligi(g.ad) * 10 + (ANADOLU_YAKASI_ADI.test(g.ad) ? 40 : 0);
      const dogrudanOkunur = g.uyeMi || (g.herkeseAcik && aktifAcikSayi < AKTIF_ACIK_TAVAN);

      await prisma.ilanKaynagi.create({
        data: {
          tur: FACEBOOK_GRUP,
          hedef: g.id,
          ad: adKirp(g.ad),
          uyeSayisi: g.uyeSayisi,
          oncelik,
          sonMesajId: 0,
          aktif: dogrudanOkunur,
          durum: dogrudanOkunur ? "AKTIF" : "ADAY",
          hasatKaynak: g.uyeMi
            ? "FB üye"
            : dogrudanOkunur
              ? "FB keşif (herkese açık)"
              : "FB keşif (katılım sırada)",
        },
      });

      if (dogrudanOkunur) {
        if (!g.uyeMi) aktifAcikSayi += 1;
        yeniAcik += 1;
      } else {
        yeniAday += 1;
      }
    }
    await new Promise((c) => setTimeout(c, 2500 + Math.random() * 2500));
  }

  await ayarKaydet(KESIF_SIRA_ANAHTAR, String((basSira + sorguAdet) % FB_KESIF_SORGULARI.length));
  await ayarKaydet(KESIF_ZAMAN_ANAHTAR, String(Date.now()));
  console.log(`[facebook] keşif bitti: +${yeniAcik} doğrudan okunacak grup, +${yeniAday} katılım adayı`);
}

/** İnsan hızında spamsız katılım: günde en fazla 5 grup, iki katılım arası en az 65 dk. Tıklama yaptıysa true döner. */
/** Hesap değişince eski hesabın grupları: önce bunlara yeniden katılınır. */
const YENIDEN_KATIL = "FB yeniden katıl";

async function guvenliKatilimYap(sayfa: Parameters<typeof fbGrubaGuvenliKatil>[0], derinlik = 0): Promise<boolean> {
  const mola = await prisma.ayar.findUnique({ where: { anahtar: KATILIM_MOLA_ANAHTAR } });
  if (mola && Date.now() < Number(mola.deger)) return false;

  const { gun, saat } = trTarihSaat();
  if (saat < 9 || saat > 21) return false;

  const sayacKayit = await prisma.ayar.findUnique({ where: { anahtar: KATILIM_SAYAC_ANAHTAR } });
  const sayac = sayacCoz(sayacKayit?.deger, gun);
  if (sayac.adet >= FB_GUNLUK_KATILIM) return false;
  if (sayac.sonMs > 0 && Date.now() - sayac.sonMs < FB_KATILIM_ARA_MS) return false;

  const aday =
    (await prisma.ilanKaynagi.findFirst({
      where: { tur: FACEBOOK_GRUP, hasatKaynak: YENIDEN_KATIL, NOT: { hedef: FACEBOOK_ORTAK_HEDEF } },
      orderBy: [{ oncelik: "desc" }, { id: "asc" }],
      select: { id: true, ad: true, hedef: true },
    })) ??
    (await prisma.ilanKaynagi.findFirst({
      where: { tur: FACEBOOK_GRUP, durum: "ADAY", NOT: { hedef: FACEBOOK_ORTAK_HEDEF } },
      orderBy: [{ oncelik: "desc" }, { uyeSayisi: "desc" }, { id: "asc" }],
      select: { id: true, ad: true, hedef: true },
    }));
  if (!aday) return false;

  // Eski keşiflerden kalmış koridor dışı aday: katılım hakkı harcamadan kapat
  const redSebep = fbGrupAdiKesinCikisSebebi(aday.ad, new Set(koridorIlKumesi((await aiTercihleriOku()).koridorIller)));
  if (redSebep) {
    await prisma.ilanKaynagi.update({
      where: { id: aday.id },
      data: { durum: "PASIF", aktif: false, hasatKaynak: "FB elendi", sonHata: `Otomatik elendi: ${redSebep}`.slice(0, 300) },
    });
    console.log(`[facebook] aday katılmadan elendi (${aday.ad.slice(0, 40)}): ${redSebep}`);
    return false;
  }

  const sonuc = await fbGrubaGuvenliKatil(sayfa, aday.hedef);
  console.log(`[facebook] güvenli katılım (${aday.ad.slice(0, 40)}): ${sonuc}`);

  if (sonuc === "KISIT_UYARISI") {
    await ayarKaydet(KATILIM_MOLA_ANAHTAR, String(Date.now() + 48 * 3600e3));
    console.warn("[facebook] hız uyarısı algılandı — 48 saat otomatik katılım/çıkış molası verildi");
    return true;
  }

  if (sonuc === "ZATEN_UYE") {
    await prisma.ilanKaynagi.update({
      where: { id: aday.id },
      data: { aktif: true, durum: "AKTIF", hasatKaynak: "FB üye", sonHata: null },
    });
    // Zaten üyeyse katılım hakkı harcanmadı → sıradakine geç (en fazla 5)
    return derinlik < 5 ? guvenliKatilimYap(sayfa, derinlik + 1) : false;
  }

  if (sonuc === "KATILDI") {
    await prisma.ilanKaynagi.update({
      where: { id: aday.id },
      data: { aktif: true, durum: "AKTIF", hasatKaynak: "FB otomatik katılım", sonHata: null },
    });
    await ayarKaydet(KATILIM_SAYAC_ANAHTAR, `${gun}:${sayac.adet + 1}:${Date.now()}`);
    return true;
  }

  if (sonuc === "ISTEK_GONDERILDI") {
    await prisma.ilanKaynagi.update({
      where: { id: aday.id },
      data: {
        aktif: false,
        durum: "PASIF",
        hasatKaynak: "FB istek gönderildi",
        sonHata: "Üyelik onayı bekleniyor (onaylanınca otomatik açılır)",
      },
    });
    await ayarKaydet(KATILIM_SAYAC_ANAHTAR, `${gun}:${sayac.adet + 1}:${Date.now()}`);
    return true;
  }

  await prisma.ilanKaynagi.update({
    where: { id: aday.id },
    data: {
      aktif: false,
      durum: "PASIF",
      hasatKaynak: "FB katılamadı",
      sonHata:
        sonuc === "SORULU_ATLANDI"
          ? "Üyelik sorusu var — spam olmaması için atlandı"
          : "Katıl butonu görünmedi",
    },
  });
  if (sonuc === "SORULU_ATLANDI") {
    await ayarKaydet(KATILIM_SAYAC_ANAHTAR, `${gun}:${sayac.adet}:${Date.now()}`);
  }
  return true;
}

/**
 * Verimsiz veya alakasız olduğu kanıtlanmış Facebook gruplarından otomatik çıkış:
 * - Üye olunmayan açık/aday grupları tarayıcı tıklaması yapmadan anında DB'de kapatır (0 ban riski).
 * - Üye olunan gruplardan günde en fazla 3 kez, en az 45 dk arayla (ve katılım yapılmamış turda) çıkar.
 */
async function guvenliCikisYap(
  sayfa: Parameters<typeof fbGruptanCik>[0],
  gorulen: Record<string, string[]>,
  verimHarita: Record<string, FbGrupVerim>,
  katilimTiklandi: boolean
): Promise<void> {
  const adaylar = await fbCikisAdaylari();
  // Üye olunan ama adından yük grubu olmadığı anlaşılan (okunmayan) gruplardan da çık
  const alakasizUye = await prisma.ilanKaynagi.findMany({
    where: { tur: FACEBOOK_GRUP, durum: "PASIF", hasatKaynak: "FB üye", NOT: { hedef: FACEBOOK_ORTAK_HEDEF } },
    select: { id: true, hedef: true, ad: true, hasatKaynak: true },
  });
  for (const g of alakasizUye) {
    if (fbYukGrubuUygunMu(g.ad) || adaylar.some((a) => a.id === g.id)) continue;
    adaylar.push({ ...g, uyeMi: true, sebep: "Yük grubu değil (alakasız)" });
  }
  if (adaylar.length === 0) return;

  // 1) Üye olunmayan açık/aday grupları tarayıcıya dokunmadan anında kapat
  const acikAdaylar = adaylar.filter((a) => !a.uyeMi);
  for (const a of acikAdaylar) {
    await prisma.ilanKaynagi.update({
      where: { id: a.id },
      data: {
        aktif: false,
        durum: "PASIF",
        hasatKaynak: "FB çıkıldı",
        sonHata: `Otomatik elendi: ${a.sebep}`.slice(0, 300),
      },
    });
    delete gorulen[a.hedef];
    console.log(`[facebook] verimsiz açık/aday grup kapatıldı: ${a.ad.slice(0, 45)} (${a.sebep})`);
  }

  // 2) Gerçekten üye olunan verimsiz gruplardan Playwright ile çıkış
  const uyeAdaylar = adaylar.filter((a) => a.uyeMi);
  if (uyeAdaylar.length === 0 || katilimTiklandi) return;

  const mola = await prisma.ayar.findUnique({ where: { anahtar: KATILIM_MOLA_ANAHTAR } });
  if (mola && Date.now() < Number(mola.deger)) return;

  const { gun, saat } = trTarihSaat();
  if (saat < 9 || saat > 21) return;

  const sayacKayit = await prisma.ayar.findUnique({ where: { anahtar: CIKIS_SAYAC_ANAHTAR } });
  const sayac = sayacCoz(sayacKayit?.deger, gun);
  if (sayac.adet >= FB_GUNLUK_CIKIS) return;
  if (sayac.sonMs > 0 && Date.now() - sayac.sonMs < FB_CIKIS_ARA_MS) return;

  const hedefAday = uyeAdaylar[0]!;
  const sonuc = await fbGruptanCik(sayfa, hedefAday.hedef);
  console.log(`[facebook] otomatik grup çıkışı (${hedefAday.ad.slice(0, 45)}): ${sonuc} — ${hedefAday.sebep}`);

  if (sonuc === "KISIT_UYARISI") {
    await ayarKaydet(KATILIM_MOLA_ANAHTAR, String(Date.now() + 48 * 3600e3));
    console.warn("[facebook] çıkışta hız uyarısı — 48 saat mola verildi");
    return;
  }

  if (sonuc === "CIKILDI" || sonuc === "ZATEN_UYE_DEGIL") {
    await prisma.ilanKaynagi.update({
      where: { id: hedefAday.id },
      data: {
        aktif: false,
        durum: "PASIF",
        hasatKaynak: "FB çıkıldı",
        sonHata: `Otomatik çıkıldı: ${hedefAday.sebep}`.slice(0, 300),
      },
    });
    delete gorulen[hedefAday.hedef];
    if (sonuc === "CIKILDI") {
      await ayarKaydet(CIKIS_SAYAC_ANAHTAR, `${gun}:${sayac.adet + 1}:${Date.now()}`);
      await gelenKutusunaEkle({
        baslik: "Facebook verimsiz gruptan çıkıldı",
        metin: `${hedefAday.ad} — ${hedefAday.sebep}`,
        url: "/ayarlar#facebook",
      }).catch(() => null);
    }
    return;
  }

  // BULUNAMADI: üst üste 2 kez çıkılamayan bozuk grubu da pasife çek ki sonsuz döngüye girmesin
  const kayit = verimHarita[String(hedefAday.id)];
  if (kayit) {
    kayit.bulunamadiSayac = (kayit.bulunamadiSayac ?? 0) + 1;
    if (kayit.bulunamadiSayac >= 2) {
      await prisma.ilanKaynagi.update({
        where: { id: hedefAday.id },
        data: {
          aktif: false,
          durum: "PASIF",
          hasatKaynak: "FB çıkıldı",
          sonHata: `Gruptan çıkış butonu bulunamadı, taramadan çıkarıldı (${hedefAday.sebep})`.slice(0, 300),
        },
      });
      delete gorulen[hedefAday.hedef];
    }
  }
}

/**
 * Adım 1 — Ortak Grup Akışı (`groups/feed`):
 * Tüm üye gruplardaki en yeni gönderileri tek sayfada okur ve kendi gruplarına (veya feed:ortak yedeğine) yazar.
 */
async function ortakAkisTara(
  sayfa: Parameters<typeof ortakGrupAkisiOku>[0],
  gorulen: Record<string, string[]>,
  sessizSet: Set<number>
): Promise<{ okunan: number; kuyruga: number }> {
  const gonderiler = await ortakGrupAkisiOku(sayfa, 8);
  if (gonderiler.length === 0) return { okunan: 0, kuyruga: 0 };

  const tumKayitlar = await prisma.ilanKaynagi.findMany({
    where: { tur: FACEBOOK_GRUP },
    select: { id: true, hedef: true, ad: true, aktif: true, durum: true, hasatKaynak: true },
  });
  const hedefMap = new Map(tumKayitlar.map((k) => [k.hedef, k]));
  const adMap = new Map(tumKayitlar.map((k) => [k.ad.toLocaleLowerCase("tr"), k]));

  let ortakYedekId: number | null = hedefMap.get(FACEBOOK_ORTAK_HEDEF)?.id ?? null;
  const grupKovalari = new Map<number, { hedef: string; ad: string; metinler: { metin: string; zaman: Date }[] }>();

  // Yalnız son 4 saatte paylaşılanlar; saati okunamayan tek tük kart sonraki tura kalır
  const { aday } = fbAdaylariAyir(gonderiler, gonderiler, false);
  for (const g of aday) {

    let kaynak =
      (g.grupId ? hedefMap.get(g.grupId) : undefined) ??
      (g.grupAdi ? adMap.get(g.grupAdi.toLocaleLowerCase("tr")) : undefined);

    if (!kaynak && g.grupId && g.grupAdi) {
      if (!fbYukGrubuUygunMu(g.grupAdi)) continue;
      const yeniKayit = await prisma.ilanKaynagi.upsert({
        where: { tur_hedef: { tur: FACEBOOK_GRUP, hedef: g.grupId } },
        create: {
          tur: FACEBOOK_GRUP,
          hedef: g.grupId,
          ad: adKirp(g.grupAdi),
          aktif: true,
          durum: "AKTIF",
          sonMesajId: 0,
          oncelik: 80 + koridorBaslikOnceligi(g.grupAdi) * 15,
          hasatKaynak: "FB üye",
        },
        update: {},
        select: { id: true, hedef: true, ad: true, aktif: true, durum: true, hasatKaynak: true },
      });
      kaynak = yeniKayit;
      hedefMap.set(yeniKayit.hedef, yeniKayit);
      adMap.set(yeniKayit.ad.toLocaleLowerCase("tr"), yeniKayit);
    }

    if (kaynak) {
      if (!kaynak.aktif || kaynak.durum !== "AKTIF" || sessizSet.has(kaynak.id)) continue;
    } else {
      if (!ortakYedekId) {
        const yedek = await prisma.ilanKaynagi.upsert({
          where: { tur_hedef: { tur: FACEBOOK_GRUP, hedef: FACEBOOK_ORTAK_HEDEF } },
          create: {
            tur: FACEBOOK_GRUP,
            hedef: FACEBOOK_ORTAK_HEDEF,
            ad: "Facebook Ortak Grup Akışı",
            aktif: true,
            durum: "AKTIF",
            sonMesajId: 0,
            oncelik: 60,
            hasatKaynak: "FB ortak akış",
          },
          update: { aktif: true, durum: "AKTIF", hasatKaynak: "FB ortak akış" },
          select: { id: true, hedef: true, ad: true, aktif: true, durum: true, hasatKaynak: true },
        });
        ortakYedekId = yedek.id;
        hedefMap.set(FACEBOOK_ORTAK_HEDEF, yedek);
      }
      kaynak = hedefMap.get(FACEBOOK_ORTAK_HEDEF)!;
    }

    const onceki = new Set(gorulen[kaynak.hedef] ?? []);
    if (fbGorulmusMu(onceki, g.anahtar, g.tazeMi, g.zamanMs)) continue;
    gorulen[kaynak.hedef] = [...(gorulen[kaynak.hedef] ?? []), g.anahtar];

    // Ortak akıştan gelen yeni gönderilerdeki WA/TG davet linklerini de topla
    await whatsappDavetleriniHasatEt(g.metin, `FB: ${kaynak.ad.slice(0, 35)}`).catch(() => null);
    const tgLinkler = linkleriHasatEt(g.metin).filter((l) => l.tur === "TME_INVITE");
    if (tgLinkler.length > 0) {
      await hasatLinkleriniKaydet(tgLinkler, { id: kaynak.id, ad: kaynak.ad }).catch(() => null);
    }

    const kova = grupKovalari.get(kaynak.id) ?? { hedef: kaynak.hedef, ad: kaynak.ad, metinler: [] };
    kova.metinler.push({ metin: g.metin, zaman: new Date(g.zamanMs ?? Date.now()) });
    grupKovalari.set(kaynak.id, kova);
  }

  let kuyruga = 0;
  if (grupKovalari.size > 0) {
    const rapor = await mesajlariKuyrugaAl(
      [...grupKovalari.entries()].map(([id, kova]) => ({
        id,
        mesajlar: kova.metinler.map(({ metin, zaman }) => ({
          mesajId: null,
          metin,
          gonderenUserId: null,
          zaman,
        })),
      })),
      { sonTaramaYazma: false }
    );
    kuyruga = rapor.kuyruga;
  }

  console.log(`[facebook] ortak akış: ${gonderiler.length} kart okundu, son 4 saatten ${aday.length}, kuyruğa +${kuyruga}`);
  return { okunan: gonderiler.length, kuyruga };
}

type Katman = FbKatman;

function agirlikliGruplariSec<
  T extends {
    id: number;
    ad: string;
    hedef: string;
    hasatKaynak: string | null;
    bulunanAdet: number;
    oncelik: number;
    sonTarama: Date | null;
    sonMesajId: number | null;
    createdAt: Date;
  },
>(adaylar: T[], son7GunHarita: Map<number, number>, limit: number, hatHarita: Map<number, number> = new Map()): T[] {
  const simdi = Date.now();
  const puanlilar = adaylar
    .filter((k) => !k.sonTarama || simdi - k.sonTarama.getTime() >= MIN_TEKRAR_MS)
    .map((k) => {
      const son7 = son7GunHarita.get(k.id) ?? 0;
      const hat = hatHarita.get(k.id) ?? 0;
      const { katman, hedefMs } = fbKatmanHedefi(k, son7, hat, simdi);
      const gecenMs = k.sonTarama ? simdi - k.sonTarama.getTime() : hedefMs * 2.2;
      const gecikmeOrani = gecenMs / hedefMs;
      const bonus = Math.min(0.35, son7 * 0.05 + (k.oncelik || 0) / 500) + Math.min(0.8, hat * 0.08);
      return { k, katman, gecikmeOrani, skor: gecikmeOrani + bonus };
    })
    .sort((a, b) => b.skor - a.skor);

  const secilen = new Map<number, T>();
  const katmanSec = (katman: Katman, kota: number, minOran: number) => {
    let sayac = 0;
    for (const p of puanlilar) {
      if (sayac >= kota || secilen.size >= limit) break;
      if (p.katman === katman && p.gecikmeOrani >= minOran && !secilen.has(p.k.id)) {
        secilen.set(p.k.id, p.k);
        sayac += 1;
      }
    }
  };

  katmanSec("ALTIN", Math.ceil(limit * 0.55), 0.92);
  katmanSec("YENI", Math.max(2, Math.floor(limit * 0.25)), 0.92);

  for (const p of puanlilar) {
    if (secilen.size >= limit) break;
    if (p.gecikmeOrani >= 0.75 && !secilen.has(p.k.id)) {
      secilen.set(p.k.id, p.k);
    }
  }
  for (const p of puanlilar) {
    if (secilen.size >= limit) break;
    if (!secilen.has(p.k.id)) secilen.set(p.k.id, p.k);
  }
  return [...secilen.values()];
}

async function oturumUyarisi(mesaj: string): Promise<void> {
  console.warn("[facebook]", mesaj);
  const { gun } = trTarihSaat();
  const k = await prisma.ayar.findUnique({ where: { anahtar: UYARI_ANAHTAR } });
  if (k?.deger === gun) return;
  await ayarKaydet(UYARI_ANAHTAR, gun);
  const { bilgiBildir } = await import("@/lib/bildirim/gonder");
  await bilgiBildir(
    "Facebook doğrulama istiyor",
    "Facebook okuyucu durdu. Yedek hesapla tarayıcıdan giriş yap, Cookie-Editor ile JSON kopyalayıp Ayarlar > Facebook grupları kutusuna yapıştır.",
    "/ayarlar#facebook",
    undefined,
    true
  ).catch(() => null);
}

async function yasOkumaUyarisi(toplam: number, belirsiz: number): Promise<void> {
  // 14.12: yalnız log — kullanıcıya iş yaramayan teknik uyarı gitmesin (Telegram yalnız gerçek arıza için)
  console.warn(`[facebook] kart yaşı okunamıyor: ${belirsiz}/${toplam} belirsiz`);
}

async function main() {
  if (!fbHazirMi()) {
    console.log("[facebook] kurulu değil / kapalı — atlandı");
    return;
  }
  const kilitBirak = fbKilitAl("cron-facebook");
  if (!kilitBirak) {
    console.log("[facebook] başka bir Facebook taraması çalışıyor — bu tur atlandı");
    return;
  }
  let kapat: (() => Promise<void>) | null = null;
  // Tur yarıda kesilse bile kuyruğa alınmış gönderiler "görüldü" ve verim istatistiği yazılsın (finally)
  let gorulen: Record<string, string[]> | null = null;
  let verimHarita: Awaited<ReturnType<typeof fbGrupVerimHaritasiOku>> | null = null;
  try {
    await fbVerimMiladiGaranti();
    const tercih = await aiTercihleriOku();
    const koridor = new Set(koridorIlKumesi(tercih.koridorIller));

    const oturum = await fbOturumAc();
    const { sayfa } = oturum;
    kapat = oturum.kapat;
    await listeYenile(sayfa);
    await kesifYap(sayfa);
    const katilimTiklandi = await guvenliKatilimYap(sayfa);

    gorulen = gorulenOku();
    verimHarita = await fbGrupVerimHaritasiOku();
    const gorulenT = gorulen;
    const verimT = verimHarita;
    const sessizSet = new Set((await sessizKaynaklar()).map((s) => s.id));

    // Adım 1: Ortak Grup Akışı — tüm üye olunan gruplardaki en yeni gönderileri anında yakala
    const ortak = await ortakAkisTara(sayfa, gorulenT, sessizSet).catch((e) => {
      console.warn("[facebook] ortak akış okunamadı:", e instanceof Error ? e.message.slice(0, 100) : e);
      return { okunan: 0, kuyruga: 0 };
    });

    // Adım 2: 3 Katmanlı Ağırlıklı Akıllı Rotasyon (Altın 45dk / Yeni-Açık 90dk / Normal 180dk)
    const tumAktif = await prisma.ilanKaynagi.findMany({
      where: {
        tur: FACEBOOK_GRUP,
        aktif: true,
        durum: "AKTIF",
        NOT: [{ hedef: { startsWith: "n8n:" } }, { hedef: FACEBOOK_ORTAK_HEDEF }],
        ...(sessizSet.size > 0 ? { id: { notIn: [...sessizSet] } } : {}),
      },
      select: {
        id: true,
        ad: true,
        hedef: true,
        hasatKaynak: true,
        bulunanAdet: true,
        oncelik: true,
        sonTarama: true,
        sonMesajId: true,
        createdAt: true,
      },
    });

    const yediGunOnce = new Date(Date.now() - 7 * 24 * 3600e3);
    const son7Uretken = await prisma.hamMesaj.groupBy({
      by: ["kaynakId"],
      where: {
        kaynakId: { in: tumAktif.map((k) => k.id) },
        createdAt: { gte: yediGunOnce },
        islendi: true,
        OR: [
          { hata: null },
          { hata: { startsWith: "Kayıt adayıydı" } },
          { hata: { startsWith: "ROTA_DEDUP" } },
        ],
      },
      _count: { _all: true },
    });
    const son7Map = new Map(
      son7Uretken.filter((x) => x.kaynakId != null).map((x) => [x.kaynakId!, x._count._all])
    );

    // Son 3 günde Ankara–İstanbul hattı (Gebze/Kocaeli/Sakarya/Düzce/Bolu) mesajı sayısı → okuma önceliği
    const hatMap = new Map<number, number>();
    {
      const ucGunOnce = new Date(Date.now() - 3 * 24 * 3600e3);
      let imlec = 0;
      for (let sayfaNo = 0; sayfaNo < 10; sayfaNo += 1) {
        const parca = await prisma.hamMesaj.findMany({
          where: { kaynakId: { in: tumAktif.map((k) => k.id) }, createdAt: { gte: ucGunOnce }, id: { gt: imlec } },
          select: { id: true, kaynakId: true, metin: true },
          orderBy: { id: "asc" },
          take: 2000,
        });
        if (parca.length === 0) break;
        imlec = parca[parca.length - 1].id;
        for (const m of parca) {
          if (m.kaynakId != null && ankaraIstanbulHattiMi(m.metin)) {
            hatMap.set(m.kaynakId, (hatMap.get(m.kaynakId) ?? 0) + 1);
          }
        }
      }
    }
    const kaynaklar = agirlikliGruplariSec(tumAktif, son7Map, TUR_BASINA_GRUP, hatMap);
    let toplam = ortak.okunan;
    let yeni = ortak.kuyruga;

    let turHata = 0;
    let yasToplam = 0;
    let yasBelirsiz = 0;
    for (const k of kaynaklar) {
      try {
        const gonderiler = await grupGonderileri(sayfa, k.hedef);
        if (gonderiler.length === 0 && k.hasatKaynak === "FB keşif (herkese açık)") {
          await prisma.ilanKaynagi.update({
            where: { id: k.id },
            data: {
              aktif: false,
              durum: "ADAY",
              hasatKaynak: "FB keşif (katılım sırada)",
              sonHata: "Gönderiler üyelik istiyor — güvenli katılıma alındı",
            },
          });
          console.log(`[facebook] ${k.ad.slice(0, 40)}: gönderi kapalı → katılım sırasına alındı`);
          continue;
        }

        const onceki = new Set(gorulenT[k.hedef] ?? []);
        const ilkKez = !(k.hedef in gorulenT);
        const taze = gonderiler.filter((g) => !fbGorulmusMu(onceki, g.anahtar, g.tazeMi, g.zamanMs));
        const { aday: adayGonderiler, belirsiz } = fbAdaylariAyir(gonderiler, taze, ilkKez);
        const belirsizler = new Set(belirsiz.map((g) => g.anahtar));
        // "Görüldü" işareti kuyruğa alındıktan SONRA: arada hata olursa gönderi kaybolmasın
        const gorulduIsaretle = () => {
          gorulenT[k.hedef] = [...(gorulenT[k.hedef] ?? []), ...taze.filter((g) => !belirsizler.has(g.anahtar)).map((g) => g.anahtar)];
        };
        toplam += gonderiler.length;

        // PostgreSQL NULL + 1 = NULL tuzağına düşmeden okuma sayacını (sonMesajId) artır!
        await prisma.ilanKaynagi.update({
          where: { id: k.id },
          data: {
            sonTarama: new Date(),
            sonMesajId: (k.sonMesajId ?? 0) + 1,
          },
        });

        let yeniDavetAdet = 0;
        for (const g of taze) {
          const waH = await whatsappDavetleriniHasatEt(g.metin, `FB: ${k.ad.slice(0, 40)}`).catch(() => null);
          if (waH) yeniDavetAdet += waH.yeni;
          const tgLinkler = linkleriHasatEt(g.metin).filter((l) => l.tur === "TME_INVITE");
          if (tgLinkler.length > 0) {
            const tgH = await hasatLinkleriniKaydet(tgLinkler, { id: k.id, ad: k.ad }).catch(() => null);
            if (tgH) yeniDavetAdet += tgH.yeni;
          }
        }

        // Dedup öncesi grup verim istatistiğini işle
        fbGrupVerimGuncelleBellek(verimT, k.id, taze, koridor, yeniDavetAdet);

        // Teşhis: Facebook gerçekten en yeni sırayla mı gösteriyor, kart yaşı okunabiliyor mu?
        const tazeSay = gonderiler.filter((g) => g.tazeMi).length;
        const bayatSay = gonderiler.filter((g) => g.bayatMi).length;
        yasToplam += gonderiler.length;
        yasBelirsiz += gonderiler.length - tazeSay - bayatSay;
        const yasDurum = `yaş: taze=${tazeSay} bayat=${bayatSay} belirsiz=${gonderiler.length - tazeSay - bayatSay}`;
        if (adayGonderiler.length === 0) {
          console.log(
            `[facebook] ${k.ad.slice(0, 40)}: ${gonderiler.length} gönderi${
              ilkKez ? " (ilk okuma — son 4 saatte taze ilan yok, eskiler geçildi)" : `, görülmemiş ${taze.length}, aday 0`
            } [${yasDurum}]`
          );
          gorulduIsaretle();
          continue;
        }
        const rapor = await mesajlariKuyrugaAl([
          {
            id: k.id,
            mesajlar: adayGonderiler.map((g) => ({
              mesajId: null,
              metin: g.metin,
              gonderenUserId: null,
              zaman: new Date(g.zamanMs ?? Date.now()),
            })),
          },
        ]);
        gorulduIsaretle();
        yeni += rapor.kuyruga;
        console.log(
          `[facebook] ${k.ad.slice(0, 40)}: ${gonderiler.length} gönderi, görülmemiş ${taze.length}, aday ${adayGonderiler.length}, kuyruğa ${rapor.kuyruga} [${yasDurum}]`
        );
        await new Promise((c) => setTimeout(c, 3000 + Math.random() * 4000));
      } catch (e) {
        if (e instanceof FbOturumHatasi) throw e;
        turHata += 1;
        console.warn(
          `[facebook] ${k.ad.slice(0, 40)}: okunamadı (${turHata}/${TUR_HATA_TAVAN}) —`,
          e instanceof Error ? e.message.slice(0, 160) : e
        );
        // FB yavaşken art arda 60 sn beklemesin, sayfa zorlanmasın (ban açısından da güvenli)
        if (turHata >= TUR_HATA_TAVAN) {
          console.warn("[facebook] turda çok hata — kalan gruplar sonraki tura bırakıldı");
          break;
        }
      }
    }

    // Kart yaşı okunamıyorsa (Facebook görünümü değişti) sessiz kalmasın: günde bir Telegram uyarısı
    if (fbYasOkumaBozukMu(yasToplam, yasBelirsiz)) {
      await yasOkumaUyarisi(yasToplam, yasBelirsiz).catch(() => null);
    }

    // Adım 3: Verimsiz veya alakasız gruplardan otomatik çıkış / ayıklama
    if (turHata < TUR_HATA_TAVAN) await guvenliCikisYap(sayfa, gorulenT, verimT, katilimTiklandi);
    console.log(
      `[facebook] hibrit tur bitti: ortakAkış+${kaynaklar.length} grup, ${toplam} gönderi, kuyruğa ${yeni}`
    );
  } catch (e) {
    if (e instanceof FbOturumHatasi) await oturumUyarisi(e.message);
    else throw e;
  } finally {
    if (verimHarita) {
      await fbGrupVerimHaritasiYaz(verimHarita).catch((e) =>
        console.warn("[facebook] verim haritası yazılamadı:", e instanceof Error ? e.message.slice(0, 100) : e)
      );
    }
    if (gorulen) {
      try {
        gorulenYaz(gorulen);
      } catch (e) {
        console.warn("[facebook] görülen listesi yazılamadı:", e instanceof Error ? e.message.slice(0, 100) : e);
      }
    }
    if (kapat) await kapat();
    kilitBirak();
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error("[facebook] hata:", e instanceof Error ? e.message : e);
  process.exit(1);
});
