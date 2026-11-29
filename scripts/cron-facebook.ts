/**
 * Facebook gruplarını okur, yeni yük gruplarını keşfeder ve insan hızında spamsız katılır.
 * - Gündüz 20 dk'da bir çalışır; tur başına en uzun süredir okunmayan 8 yük grubunu okur.
 * - Hesap hiç gruba üye değilse bile (veya 3 saatte bir) arama yapıp:
 *   1) Herkese açık yük gruplarını hiç "Katıl" basmadan doğrudan okumaya başlar (sıfır spam riski).
 *   2) Özel grupları ADAY sırasına alır; günde en fazla 5 gruba, en az 65 dk arayla katılır.
 *
 *   npm run ts -- scripts/cron-facebook.ts
 */
import { prisma } from "@/lib/prisma";
import { katilimRedSebebi, koridorBaslikOnceligi } from "@/lib/bolgeler";
import { hasatLinkleriniKaydet, linkleriHasatEt } from "@/lib/kaynaklar/linkHasat";
import { mesajlariKuyrugaAl } from "@/lib/kaynaklar/telegramUye";
import {
  alakasizGrupAdiMi,
  whatsappDavetleriniHasatEt,
  yukGrubuAdiMi,
} from "@/lib/kaynaklar/whatsapp";
import {
  FACEBOOK_GRUP,
  FB_KESIF_SORGULARI,
  FbOturumHatasi,
  fbGrubaGuvenliKatil,
  fbGruplariAra,
  fbHazirMi,
  fbKilitAl,
  fbOturumAc,
  gorulenOku,
  gorulenYaz,
  grupGonderileri,
  katilinanGruplar,
} from "@/lib/kaynaklar/facebook";
import { sessizKaynaklar } from "@/lib/kaynaklar/verimsizKaynak";

const TUR_BASINA_GRUP = Number(process.env.FB_TUR_GRUP) || 10;
const LISTE_YENILE_MS = 2 * 60 * 60 * 1000;
const KESIF_ARA_MS = 3 * 3600e3;
const AKTIF_ACIK_TAVAN = 55;
const FB_GUNLUK_KATILIM = 5;
const FB_KATILIM_ARA_MS = 65 * 60 * 1000;

const LISTE_ANAHTAR = "fb_grup_liste_zaman";
const UYARI_ANAHTAR = "fb_oturum_uyari_gun";
const KESIF_ZAMAN_ANAHTAR = "fb_kesif_zaman";
const KESIF_SIRA_ANAHTAR = "fb_kesif_sira";
const KATILIM_SAYAC_ANAHTAR = "fb_katilim_sayac";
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

async function listeYenile(sayfa: Parameters<typeof katilinanGruplar>[0]): Promise<void> {
  const son = await prisma.ayar.findUnique({ where: { anahtar: LISTE_ANAHTAR } });
  if (son && Date.now() - Number(son.deger) < LISTE_YENILE_MS && process.env.FB_LISTE_YENILE !== "1") return;
  const gruplar = await katilinanGruplar(sayfa);
  const mevcutlar = await prisma.ilanKaynagi.findMany({
    where: { tur: FACEBOOK_GRUP, hedef: { in: gruplar.map((g) => g.id) } },
    select: { hedef: true, aktif: true, durum: true, hasatKaynak: true, sonHata: true },
  });
  const mevcutHarita = new Map(mevcutlar.map((m) => [m.hedef, m]));

  let yuk = 0;
  for (const g of gruplar) {
    const uygun = fbYukGrubuUygunMu(g.ad);
    const oncelik = 80 + koridorBaslikOnceligi(g.ad) * 15;
    if (uygun) yuk += 1;
    const varOlan = mevcutHarita.get(g.id);
    // Yöneticinin Ayarlar'dan elle duraklattığı grubu yeniden zorla açma;
    // ANCAK katılım isteği onaylanmış ("FB istek gönderildi") grupları mutlaka AKTIF yap!
    const istekBekliyordu =
      varOlan?.hasatKaynak === "FB istek gönderildi" ||
      /istek gönderildi|üyelik sorusu|katıl butonu/i.test(varOlan?.sonHata || "");
    const elleDuraklatilmis =
      varOlan?.durum === "PASIF" && varOlan.aktif === false && !istekBekliyordu;
    await prisma.ilanKaynagi.upsert({
      where: { tur_hedef: { tur: FACEBOOK_GRUP, hedef: g.id } },
      create: {
        tur: FACEBOOK_GRUP,
        hedef: g.id,
        ad: g.ad.slice(0, 120),
        aktif: uygun,
        durum: uygun ? "AKTIF" : "PASIF",
        oncelik,
        hasatKaynak: "FB üye",
      },
      update: elleDuraklatilmis
        ? { ad: g.ad.slice(0, 120) }
        : {
            ad: g.ad.slice(0, 120),
            aktif: uygun,
            durum: uygun ? "AKTIF" : "PASIF",
            oncelik,
            hasatKaynak: "FB üye",
            sonHata: null,
          },
    });
  }
  // Yeni bağımsız hesaba geçildiğinde veritabanındaki eski hazır 61 yük grubu linkini çöpe atma:
  // üye olunmamış eski kayıtları "FB keşif (herkese açık)" olarak işaretle ki açıksa hemen okunsun,
  // özel grupsa ilk okumada otomatik olarak güvenli katılım (ADAY) sırasına geçsin.
  if (gruplar.length > 0) {
    await prisma.ilanKaynagi.updateMany({
      where: {
        tur: FACEBOOK_GRUP,
        hedef: { notIn: gruplar.map((g) => g.id) },
        hasatKaynak: "FB üye",
      },
      data: { aktif: false, durum: "PASIF" },
    });
  }
  await prisma.ilanKaynagi.updateMany({
    where: {
      tur: FACEBOOK_GRUP,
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
    where: { tur: FACEBOOK_GRUP, durum: { in: ["AKTIF", "ADAY"] } },
  });
  const sonKesif = await prisma.ayar.findUnique({ where: { anahtar: KESIF_ZAMAN_ANAHTAR } });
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
  // İlk kurulumda (grup azken) 3 sorgu, normalde 2 sorgu tara
  const sorguAdet = mevcutSayi < 8 ? 3 : 2;
  let aktifSayi = await prisma.ilanKaynagi.count({
    where: { tur: FACEBOOK_GRUP, aktif: true, durum: "AKTIF" },
  });

  let yeniAcik = 0;
  let yeniAday = 0;

  for (let i = 0; i < sorguAdet; i++) {
    const sorgu = FB_KESIF_SORGULARI[(basSira + i) % FB_KESIF_SORGULARI.length];
    const bulunan = await fbGruplariAra(sayfa, sorgu);
    for (const g of bulunan) {
      if (!fbYukGrubuUygunMu(g.ad)) continue;
      if (g.uyeSayisi !== null && g.uyeSayisi < 150) continue;

      const varOlan = await prisma.ilanKaynagi.findUnique({
        where: { tur_hedef: { tur: FACEBOOK_GRUP, hedef: g.id } },
        select: { id: true },
      });
      if (varOlan) continue;

      const oncelik = Math.min(50, Math.max(5, Math.round((g.uyeSayisi ?? 800) / 1000)));
      const dogrudanOkunur = g.uyeMi || (g.herkeseAcik && aktifSayi < AKTIF_ACIK_TAVAN);

      await prisma.ilanKaynagi.create({
        data: {
          tur: FACEBOOK_GRUP,
          hedef: g.id,
          ad: g.ad.slice(0, 120),
          uyeSayisi: g.uyeSayisi,
          oncelik,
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
        aktifSayi += 1;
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

function katilimSayaciCoz(deger: string | null | undefined, bugun: string): { adet: number; sonMs: number } {
  if (!deger) return { adet: 0, sonMs: 0 };
  const [gun, adetHam, sonHam] = deger.split(":");
  const sonMs = Number(sonHam) || 0;
  if (gun !== bugun) return { adet: 0, sonMs };
  return { adet: Number(adetHam) || 0, sonMs };
}

/** İnsan hızında spamsız katılım: günde en fazla 5 grup, iki katılım arası en az 65 dk. */
async function guvenliKatilimYap(sayfa: Parameters<typeof fbGrubaGuvenliKatil>[0]): Promise<void> {
  const mola = await prisma.ayar.findUnique({ where: { anahtar: KATILIM_MOLA_ANAHTAR } });
  if (mola && Date.now() < Number(mola.deger)) {
    return;
  }

  const { gun, saat } = trTarihSaat();
  if (saat < 9 || saat > 21) return;

  const sayacKayit = await prisma.ayar.findUnique({ where: { anahtar: KATILIM_SAYAC_ANAHTAR } });
  const sayac = katilimSayaciCoz(sayacKayit?.deger, gun);
  if (sayac.adet >= FB_GUNLUK_KATILIM) return;
  if (sayac.sonMs > 0 && Date.now() - sayac.sonMs < FB_KATILIM_ARA_MS) return;

  const aday = await prisma.ilanKaynagi.findFirst({
    where: { tur: FACEBOOK_GRUP, durum: "ADAY" },
    orderBy: [{ oncelik: "desc" }, { uyeSayisi: "desc" }, { id: "asc" }],
    select: { id: true, ad: true, hedef: true },
  });
  if (!aday) return;

  const sonuc = await fbGrubaGuvenliKatil(sayfa, aday.hedef);
  console.log(`[facebook] güvenli katılım (${aday.ad.slice(0, 40)}): ${sonuc}`);

  if (sonuc === "KISIT_UYARISI") {
    await ayarKaydet(KATILIM_MOLA_ANAHTAR, String(Date.now() + 48 * 3600e3));
    console.warn("[facebook] hız uyarısı algılandı — 48 saat otomatik katılım molası verildi");
    return;
  }

  if (sonuc === "ZATEN_UYE") {
    await prisma.ilanKaynagi.update({
      where: { id: aday.id },
      data: { aktif: true, durum: "AKTIF", hasatKaynak: "FB üye", sonHata: null },
    });
    return;
  }

  if (sonuc === "KATILDI") {
    await prisma.ilanKaynagi.update({
      where: { id: aday.id },
      data: { aktif: true, durum: "AKTIF", hasatKaynak: "FB otomatik katılım", sonHata: null },
    });
    await ayarKaydet(KATILIM_SAYAC_ANAHTAR, `${gun}:${sayac.adet + 1}:${Date.now()}`);
    return;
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
    return;
  }

  await prisma.ilanKaynagi.update({
    where: { id: aday.id },
    data: {
      aktif: false,
      durum: "PASIF",
      sonHata:
        sonuc === "SORULU_ATLANDI"
          ? "Üyelik sorusu var — spam olmaması için atlandı"
          : "Katıl butonu görünmedi",
    },
  });
  // SORULU_ATLANDI durumunda pencere gönderilmeden kapatıldığı için günlük 5 katılım kotasını yakma;
  // yalnız art arda tıklama olmaması için zaman damgasını güncelle.
  if (sonuc === "SORULU_ATLANDI") {
    await ayarKaydet(KATILIM_SAYAC_ANAHTAR, `${gun}:${sayac.adet}:${Date.now()}`);
  }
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
    "/ayarlar#facebook"
  ).catch(() => null);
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
  try {
    const oturum = await fbOturumAc();
    const { sayfa } = oturum;
    kapat = oturum.kapat;
    await listeYenile(sayfa);
    await kesifYap(sayfa);
    await guvenliKatilimYap(sayfa);

    const sessizIdler = (await sessizKaynaklar()).map((s) => s.id);
    const kaynaklar = await prisma.ilanKaynagi.findMany({
      where: {
        tur: FACEBOOK_GRUP,
        aktif: true,
        durum: "AKTIF",
        NOT: { hedef: { startsWith: "n8n:" } },
        ...(sessizIdler.length > 0 ? { id: { notIn: sessizIdler } } : {}),
      },
      orderBy: [{ sonTarama: { sort: "asc", nulls: "first" } }, { oncelik: "desc" }],
      take: TUR_BASINA_GRUP,
      select: { id: true, ad: true, hedef: true, hasatKaynak: true },
    });
    const gorulen = gorulenOku();
    let toplam = 0;
    let yeni = 0;
    for (const k of kaynaklar) {
      const gonderiler = await grupGonderileri(sayfa, k.hedef);
      // Herkese açık sanılan grup gönderileri göstermiyorsa katılma sırasına al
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

      const onceki = new Set(gorulen[k.hedef] ?? []);
      const ilkKez = !(k.hedef in gorulen);
      const taze = gonderiler.filter((g) => !onceki.has(g.anahtar));
      gorulen[k.hedef] = [...(gorulen[k.hedef] ?? []), ...taze.map((g) => g.anahtar)];
      toplam += gonderiler.length;
      await prisma.ilanKaynagi.update({ where: { id: k.id }, data: { sonTarama: new Date() } });

      // İlk okumada bile gönderilerdeki WhatsApp ve Telegram grup davet linklerini topla -> otomatik girsin
      for (const g of taze) {
        await whatsappDavetleriniHasatEt(g.metin, `FB: ${k.ad.slice(0, 40)}`).catch(() => null);
        const tgLinkler = linkleriHasatEt(g.metin).filter((l) => l.tur === "TME_INVITE");
        if (tgLinkler.length > 0) {
          await hasatLinkleriniKaydet(tgLinkler, { id: k.id, ad: k.ad }).catch(() => null);
        }
      }

      const adayGonderiler = ilkKez
        ? taze.filter((g) => g.tazeMi)
        : taze.filter((g) => !g.bayatMi);
      if (adayGonderiler.length === 0) {
        console.log(
          `[facebook] ${k.ad.slice(0, 40)}: ${gonderiler.length} gönderi${
            ilkKez ? " (ilk okuma — son 2 saatte taze ilan yok, eskiler geçildi)" : ", yeni yok"
          }`
        );
        continue;
      }
      const rapor = await mesajlariKuyrugaAl([
        {
          id: k.id,
          mesajlar: adayGonderiler.map((g) => ({
            mesajId: null,
            metin: g.metin,
            gonderenUserId: null,
            zaman: new Date(),
          })),
        },
      ]);
      yeni += rapor.kuyruga;
      console.log(
        `[facebook] ${k.ad.slice(0, 40)}: ${gonderiler.length} gönderi, yeni ${taze.length}, kuyruğa ${rapor.kuyruga}`
      );
      await new Promise((c) => setTimeout(c, 3000 + Math.random() * 4000));
    }
    gorulenYaz(gorulen);
    console.log(`[facebook] tur bitti: ${kaynaklar.length} grup, ${toplam} gönderi, kuyruğa ${yeni}`);
  } catch (e) {
    if (e instanceof FbOturumHatasi) await oturumUyarisi(e.message);
    else throw e;
  } finally {
    if (kapat) await kapat();
    kilitBirak();
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error("[facebook] hata:", e instanceof Error ? e.message : e);
  process.exit(1);
});
