/**
 * Ayarlar > Facebook canlı test & 10 grupluk anlık koridor yük taraması.
 * - Normal kip: 1 grubu hızlıca okuyup bağlantıyı doğrular (~20 sn).
 * - `--tam` kipi: Arka planda 10 aktif yük grubunu gezer, ilerlemeyi Ayar tablosuna yazar,
 *   gece saatinde bile (testModu: true) AI kuyruğunu çalıştırıp koridor ilanlarını Yük Bul'a düşürür.
 */
import { prisma } from "@/lib/prisma";
import { koridorBaslikOnceligi, katilimRedSebebi } from "@/lib/bolgeler";
import {
  FACEBOOK_GRUP,
  FACEBOOK_ORTAK_HEDEF,
  FB_KESIF_SORGULARI,
  FbOturumHatasi,
  fbDurumOku,
  fbGruplariAra,
  fbHazirMi,
  fbKilitAl,
  fbOturumAc,
  gorulenOku,
  gorulenYaz,
  grupGonderileri,
  katilinanGruplar,
  ortakGrupAkisiOku,
} from "@/lib/kaynaklar/facebook";
import { hasatLinkleriniKaydet, linkleriHasatEt } from "@/lib/kaynaklar/linkHasat";
import { kuyrugunuCoz, mesajlariKuyrugaAl } from "@/lib/kaynaklar/telegramUye";
import { alakasizGrupAdiMi, whatsappDavetleriniHasatEt, yukGrubuAdiMi } from "@/lib/kaynaklar/whatsapp";

const CIKTI_ETIKET = "__FB_TEST_JSON__";
export const FB_TARAMA_DURUM_ANAHTAR = "fb_canli_tarama_durum";

type TaramaDurum = {
  durum: "calisiyor" | "bitti" | "hata";
  mesaj: string;
  yeniIlan?: number;
  guncellemeMs: number;
};

async function durumYaz(d: TaramaDurum): Promise<void> {
  const deger = JSON.stringify(d);
  await prisma.ayar
    .upsert({
      where: { anahtar: FB_TARAMA_DURUM_ANAHTAR },
      create: { anahtar: FB_TARAMA_DURUM_ANAHTAR, deger },
      update: { deger },
    })
    .catch(() => null);
}

function yazdir(nesne: { ok: boolean; mesaj?: string; hata?: string }) {
  console.log(`${CIKTI_ETIKET}${JSON.stringify(nesne)}`);
}

async function tamKoridorTaramasiYap(): Promise<void> {
  const durum = fbDurumOku();
  if (!durum.tarayiciKurulu || !durum.oturumKayitli || !fbHazirMi()) {
    await durumYaz({
      durum: "hata",
      mesaj: "Facebook oturumu veya sunucu tarayıcısı hazır değil.",
      guncellemeMs: Date.now(),
    });
    return;
  }

  const kilitBirak = fbKilitAl("fb-canli-test-tam");
  if (!kilitBirak) {
    await durumYaz({
      durum: "hata",
      mesaj: "Şu an arka planda otomatik Facebook taraması çalışıyor (bir tur 10–15 dakika sürebilir). Biraz sonra tekrar başlatabilirsin.",
      guncellemeMs: Date.now(),
    });
    return;
  }

  await durumYaz({
    durum: "calisiyor",
    mesaj: "Facebook açılıyor ve koridor yük grupları seçiliyor...",
    guncellemeMs: Date.now(),
  });

  let kapat: (() => Promise<void>) | null = null;
  try {
    const oturum = await fbOturumAc();
    const { sayfa } = oturum;
    kapat = oturum.kapat;

    // Son 30 dk içinde üye listesi eşitlenmediyse elle girilen grupları da al
    const sonListe = await prisma.ayar.findUnique({ where: { anahtar: "fb_grup_liste_zaman" } });
    if (!sonListe || Date.now() - Number(sonListe.deger) > 30 * 60 * 1000) {
      await durumYaz({
        durum: "calisiyor",
        mesaj: "Katıldığın Facebook grupları eşitleniyor...",
        guncellemeMs: Date.now(),
      });
      const uyeGruplari = await katilinanGruplar(sayfa);
      const mevcutlar = await prisma.ilanKaynagi.findMany({
        where: { tur: FACEBOOK_GRUP, hedef: { in: uyeGruplari.map((g) => g.id) } },
        select: { hedef: true, aktif: true, durum: true, hasatKaynak: true },
      });
      const mevcutHarita = new Map(mevcutlar.map((m) => [m.hedef, m]));

      for (const g of uyeGruplari) {
        const uygun =
          !alakasizGrupAdiMi(g.ad) &&
          !katilimRedSebebi(g.ad) &&
          !(/bo[şs]\s*ara[çc]/i.test(g.ad) && !/y[üu]k/i.test(g.ad)) &&
          (yukGrubuAdiMi(g.ad) ||
            /nakliy|y[üu]k|lojistik|t[ıi]r|kamyon|sevkiyat|ta[şs][ıi]ma|garaj|ambar|koop/i.test(g.ad));
        const varOlan = mevcutHarita.get(g.id);
        const elleDuraklatilmis =
          varOlan?.hasatKaynak === "FB çıkıldı" ||
          (varOlan?.durum === "PASIF" && varOlan.aktif === false && varOlan.hasatKaynak !== "FB istek gönderildi");
        await prisma.ilanKaynagi.upsert({
          where: { tur_hedef: { tur: FACEBOOK_GRUP, hedef: g.id } },
          create: {
            tur: FACEBOOK_GRUP,
            hedef: g.id,
            ad: g.ad.slice(0, 120),
            aktif: uygun,
            durum: uygun ? "AKTIF" : "PASIF",
            oncelik: 80,
            hasatKaynak: "FB üye",
          },
          update: elleDuraklatilmis
            ? { ad: g.ad.slice(0, 120) }
            : {
                ad: g.ad.slice(0, 120),
                aktif: uygun,
                durum: uygun ? "AKTIF" : "PASIF",
                oncelik: 80,
                hasatKaynak: "FB üye",
                sonHata: null,
              },
        });
      }
      await prisma.ayar.upsert({
        where: { anahtar: "fb_grup_liste_zaman" },
        create: { anahtar: "fb_grup_liste_zaman", deger: String(Date.now()) },
        update: { deger: String(Date.now()) },
      });
    }

    const tumAktif = await prisma.ilanKaynagi.findMany({
      where: {
        tur: FACEBOOK_GRUP,
        aktif: true,
        durum: "AKTIF",
        NOT: [{ hedef: { startsWith: "n8n:" } }, { hedef: FACEBOOK_ORTAK_HEDEF }],
      },
      select: { id: true, ad: true, hedef: true, oncelik: true, hasatKaynak: true, sonTarama: true, sonMesajId: true },
    });

    // Koridor şehir adı geçen + üye olunan grupları en öne al
    const sirali = [...tumAktif].sort((a, b) => {
      const uyeA = a.hasatKaynak === "FB üye" ? 100 : 0;
      const uyeB = b.hasatKaynak === "FB üye" ? 100 : 0;
      const korA = koridorBaslikOnceligi(a.ad) * 25 + uyeA + (a.oncelik ?? 0);
      const korB = koridorBaslikOnceligi(b.ad) * 25 + uyeB + (b.oncelik ?? 0);
      if (korB !== korA) return korB - korA;
      return (a.sonTarama?.getTime() ?? 0) - (b.sonTarama?.getTime() ?? 0);
    });

    const gorulen = gorulenOku();
    const hedefSayi = 10;
    let okunanGrup = 0;
    let toplamGonderi = 0;
    let toplamKuyruk = 0;
    let toplamWaDavet = 0;
    const baslangicHamId = (await prisma.hamMesaj.findFirst({ orderBy: { id: "desc" }, select: { id: true } }))?.id ?? 0;
    const baslangicIlanId = (await prisma.yukIlani.findFirst({ orderBy: { id: "desc" }, select: { id: true } }))?.id ?? 0;

    // Önce tüm üye grupların ortak kronolojik akışını (groups/feed) tek sayfada tara!
    await durumYaz({
      durum: "calisiyor",
      mesaj: "Üye olunan tüm Facebook gruplarının ortak akışı (groups/feed) taranıyor...",
      guncellemeMs: Date.now(),
    });
    const ortakKartlar = await ortakGrupAkisiOku(sayfa, 5).catch(() => []);
    if (ortakKartlar.length > 0) {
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
        select: { id: true },
      });
      const hedefMap = new Map(tumAktif.map((x) => [x.hedef, x.id]));
      const kova = new Map<number, string[]>();
      for (const p of ortakKartlar) {
        if (p.bayatMi) continue;
        const hAnahtar = p.grupId && hedefMap.has(p.grupId) ? p.grupId : FACEBOOK_ORTAK_HEDEF;
        const kId = (p.grupId ? hedefMap.get(p.grupId) : undefined) ?? yedek.id;
        const onceki = new Set(gorulen[hAnahtar] ?? []);
        if (onceki.has(p.anahtar)) continue;
        gorulen[hAnahtar] = [...(gorulen[hAnahtar] ?? []), p.anahtar];
        toplamGonderi += 1;
        const arr = kova.get(kId) ?? [];
        arr.push(p.metin);
        kova.set(kId, arr);
      }
      if (kova.size > 0) {
        const r = await mesajlariKuyrugaAl(
          [...kova.entries()].map(([id, metinler]) => ({
            id,
            mesajlar: metinler.map((metin) => ({ mesajId: null, metin, gonderenUserId: null, zaman: new Date() })),
          }))
        );
        toplamKuyruk += r.kuyruga;
      }
    }

    for (const g of sirali) {
      if (okunanGrup >= hedefSayi) break;

      await durumYaz({
        durum: "calisiyor",
        mesaj: `Taranıyor (${okunanGrup + 1}/${hedefSayi}): «${g.ad.slice(0, 38)}» — şimdiye kadar ${toplamGonderi} gönderi, ${toplamKuyruk} koridor adayı...`,
        guncellemeMs: Date.now(),
      });

      const gonderiler = await grupGonderileri(sayfa, g.hedef, 3);
      if (gonderiler.length === 0) {
        if (g.hasatKaynak === "FB keşif (herkese açık)") {
          await prisma.ilanKaynagi.update({
            where: { id: g.id },
            data: { aktif: false, durum: "ADAY", hasatKaynak: "FB keşif (katılım sırada)" },
          });
        }
        continue;
      }

      okunanGrup += 1;
      toplamGonderi += gonderiler.length;

      const onceki = new Set(gorulen[g.hedef] ?? []);
      const ilkKez = !(g.hedef in gorulen);
      const taze = gonderiler.filter((p) => !onceki.has(p.anahtar));
      gorulen[g.hedef] = [...(gorulen[g.hedef] ?? []), ...taze.map((p) => p.anahtar)];

      for (const p of taze) {
        const h = await whatsappDavetleriniHasatEt(p.metin, `FB: ${g.ad.slice(0, 35)}`).catch(
          () => ({ yeni: 0, mevcut: 0 })
        );
        toplamWaDavet += h.yeni;
        const tgLinkler = linkleriHasatEt(p.metin).filter((l) => l.tur === "TME_INVITE");
        if (tgLinkler.length > 0) {
          await hasatLinkleriniKaydet(tgLinkler, { id: g.id, ad: g.ad }).catch(() => null);
        }
      }

      // İlk kez okunan grupta günler önceki bayat gönderileri bugünün tarihiyle kuyruğa basma;
      // yalnız son 4 saatin taze gönderilerini (p.tazeMi) al; sonraki okumalarda da sabitlenmiş bayatları atla.
      const adayGonderiler = ilkKez ? taze.filter((p) => p.tazeMi) : taze.filter((p) => !p.bayatMi);
      if (adayGonderiler.length > 0) {
        const rapor = await mesajlariKuyrugaAl([
          {
            id: g.id,
            mesajlar: adayGonderiler.slice(0, 30).map((p) => ({
              mesajId: null,
              metin: p.metin,
              gonderenUserId: null,
              zaman: new Date(),
            })),
          },
        ]);
        toplamKuyruk += rapor.kuyruga;
      }

      await prisma.ilanKaynagi.update({
        where: { id: g.id },
        data: { sonTarama: new Date(), sonMesajId: (g.sonMesajId ?? 0) + 1 },
      });

      await new Promise((c) => setTimeout(c, 2200 + Math.random() * 2000));
    }

    gorulenYaz(gorulen);

    let uretilenIlan = 0;
    let dedupYenilenen = 0;
    let bolgeDisi = 0;
    let bosAracSohbet = 0;
    let rotaEksik = 0;
    let aracRed = 0;
    let aiHataNotu: string | null = null;

    if (toplamKuyruk > 0) {
      await durumYaz({
        durum: "calisiyor",
        mesaj: `${okunanGrup} gruptan ${toplamGonderi} gönderi okundu (${toplamKuyruk} yük adayı). Claude AI koridor yüklerini ayıklıyor...`,
        guncellemeMs: Date.now(),
      });

      const fbBekleyen = await prisma.hamMesaj.findMany({
        where: {
          id: { gt: baslangicHamId },
          islendi: false,
          kaynak: { tur: FACEBOOK_GRUP },
        },
        orderBy: { id: "desc" },
        take: 60,
        select: { id: true },
      });
      const fbIdler = fbBekleyen.map((m) => m.id);

      for (let tur = 0; tur < 2; tur++) {
        const dilim = fbIdler.slice(tur * 30, (tur + 1) * 30);
        if (dilim.length === 0) break;
        try {
          const aiRapor = await kuyrugunuCoz(dilim.length, {
            testModu: true,
            mesajIdler: dilim,
          });
          if (aiRapor.hata) {
            aiHataNotu = aiRapor.hata;
            break;
          }
          uretilenIlan += aiRapor.yeniIlan ?? 0;
          dedupYenilenen += aiRapor.dedupAtlanan ?? 0;
          bolgeDisi += aiRapor.bolgeElenen ?? 0;
          bosAracSohbet += aiRapor.funnel?.aiCevapBos ?? 0;
          rotaEksik += aiRapor.funnel?.rotaYok ?? 0;
          aracRed += aiRapor.funnel?.aracRed ?? 0;
        } catch (err) {
          aiHataNotu = err instanceof Error ? err.message : String(err);
          break;
        }
      }

      // Tarama sürerken arka plandaki dakikalık cron-ai-kuyruk erken grupların mesajlarını bizden önce çözmüş olabilir:
      // bu test sırasında Facebook kaynaklarından üretilen gerçek YukIlani sayısını da kontrol et!
      const dbYeniFbIlan = await prisma.yukIlani.count({
        where: {
          id: { gt: baslangicIlanId },
          durum: { notIn: ["ARSIV", "ELENDI"] },
          kaynak: { tur: FACEBOOK_GRUP },
        },
      });
      if (dbYeniFbIlan > uretilenIlan) {
        uretilenIlan = dbYeniFbIlan;
      }
    }

    if (aiHataNotu) {
      await durumYaz({
        durum: "hata",
        mesaj: `Facebook'tan ${toplamGonderi} gönderi okundu ancak AI çözümlemede uyarı verdi: ${aiHataNotu}`,
        guncellemeMs: Date.now(),
      });
      return;
    }

    const elemeDetay = [
      bosAracSohbet > 0 ? `${bosAracSohbet} boş araç/sohbet` : null,
      bolgeDisi > 0 ? `${bolgeDisi} koridor dışı bölge` : null,
      rotaEksik > 0 ? `${rotaEksik} eksik rota/numara` : null,
      aracRed > 0 ? `${aracRed} farklı araç tipi` : null,
    ]
      .filter(Boolean)
      .join(", ");

    await durumYaz({
      durum: "bitti",
      yeniIlan: uretilenIlan,
      mesaj:
        `Tarama tamamlandı! ${okunanGrup} Facebook grubundan ${toplamGonderi} gönderi okundu, ` +
        `${toplamKuyruk} taze yük adayı incelendi → Senin güzergâhlarında ${uretilenIlan} yeni tır ilanı Yük Bul ekranına eklendi` +
        `${dedupYenilenen > 0 ? ` (${dedupYenilenen} mevcut ilan güncellendi)` : ""}` +
        `${elemeDetay ? ` (Elenen: ${elemeDetay})` : ""}` +
        `${toplamWaDavet > 0 ? `, ayrıca ${toplamWaDavet} yeni WhatsApp grubu yakalandı` : ""}!`,
      guncellemeMs: Date.now(),
    });
  } catch (e) {
    await durumYaz({
      durum: "hata",
      mesaj: e instanceof Error ? e.message : "Tarama sırasında hata oluştu.",
      guncellemeMs: Date.now(),
    });
  } finally {
    if (kapat) await kapat();
    kilitBirak();
    await prisma.$disconnect();
  }
}

async function hizliTestYap() {
  const durum = fbDurumOku();
  if (!durum.tarayiciKurulu) {
    yazdir({ ok: false, hata: "Sunucu tarayıcısı (/home/yukavci/fbtest) kurulu görünmüyor." });
    return;
  }
  if (!durum.oturumKayitli || !fbHazirMi()) {
    yazdir({
      ok: false,
      hata: "Facebook oturum dosyası bulunamadı veya eksik. Çerezi tekrar yapıştırıp kaydet.",
    });
    return;
  }

  const kilitBirak = fbKilitAl("fb-canli-test-hizli");
  if (!kilitBirak) {
    yazdir({
      ok: false,
      hata: "Şu an arka planda başka bir Facebook taraması çalışıyor (bir tur 10–15 dakika sürebilir). Biraz sonra tekrar dene.",
    });
    return;
  }

  let kapat: (() => Promise<void>) | null = null;
  try {
    const oturum = await fbOturumAc();
    const { sayfa } = oturum;
    kapat = oturum.kapat;

    const adayGruplar = await prisma.ilanKaynagi.findMany({
      where: {
        tur: FACEBOOK_GRUP,
        aktif: true,
        durum: "AKTIF",
        NOT: [{ hedef: { startsWith: "n8n:" } }, { hedef: FACEBOOK_ORTAK_HEDEF }],
      },
      orderBy: [{ oncelik: "desc" }, { sonTarama: { sort: "asc", nulls: "first" } }],
      take: 3,
      select: { id: true, ad: true, hedef: true, sonMesajId: true },
    });

    const gorulen = gorulenOku();
    for (const g of adayGruplar) {
      const gonderiler = await grupGonderileri(sayfa, g.hedef, 1);
      if (gonderiler.length === 0) continue;

      const onceki = new Set(gorulen[g.hedef] ?? []);
      const ilkKez = !(g.hedef in gorulen);
      const taze = gonderiler.filter((p) => !onceki.has(p.anahtar));
      gorulen[g.hedef] = [...(gorulen[g.hedef] ?? []), ...taze.map((p) => p.anahtar)];
      gorulenYaz(gorulen);

      let toplamWaDavet = 0;
      for (const p of taze) {
        const h = await whatsappDavetleriniHasatEt(p.metin, `FB: ${g.ad.slice(0, 35)}`).catch(
          () => ({ yeni: 0, mevcut: 0 })
        );
        toplamWaDavet += h.yeni;
      }

      const adayGonderiler = ilkKez ? taze.filter((p) => p.tazeMi) : taze.filter((p) => !p.bayatMi);
      let kuyruga = 0;
      if (adayGonderiler.length > 0) {
        const rapor = await mesajlariKuyrugaAl([
          {
            id: g.id,
            mesajlar: adayGonderiler.slice(0, 15).map((p) => ({
              mesajId: null,
              metin: p.metin,
              gonderenUserId: null,
              zaman: new Date(),
            })),
          },
        ]);
        kuyruga = rapor.kuyruga;
      }

      await prisma.ilanKaynagi.update({
        where: { id: g.id },
        data: { sonTarama: new Date(), sonMesajId: (g.sonMesajId ?? 0) + 1 },
      });

      let uretilenIlan = 0;
      if (kuyruga > 0) {
        const fbBekleyen = await prisma.hamMesaj.findMany({
          where: { islendi: false, kaynakId: g.id },
          orderBy: { id: "desc" },
          take: 8,
          select: { id: true },
        });
        const idler = fbBekleyen.map((m) => m.id);
        if (idler.length > 0) {
          const aiRapor = await kuyrugunuCoz(idler.length, {
            testModu: true,
            mesajIdler: idler,
          }).catch(() => null);
          uretilenIlan = aiRapor?.yeniIlan ?? 0;
        }
      }

      const ornekMetin = gonderiler[0].metin.replace(/\s+/g, " ").slice(0, 130);
      yazdir({
        ok: true,
        mesaj:
          `Bağlantı süper çalışıyor! «${g.ad}» grubundan ${gonderiler.length} gönderi okundu, ` +
          `${kuyruga} taze yük adayı işlendi → ${uretilenIlan} yeni ilan Yük Bul ekranına eklendi` +
          `${toplamWaDavet > 0 ? `, ${toplamWaDavet} yeni WhatsApp grubu sıraya alındı` : ""}. ` +
          `Örnek: "${ornekMetin}…"`,
      });
      return;
    }

    const bulunan = await fbGruplariAra(sayfa, FB_KESIF_SORGULARI[0]);
    yazdir({
      ok: true,
      mesaj: `Facebook girişi başarılı! Aramada ${bulunan.length} grup görüldü.`,
    });
  } catch (e) {
    if (e instanceof FbOturumHatasi) {
      yazdir({ ok: false, hata: e.message });
      return;
    }
    yazdir({
      ok: false,
      hata: e instanceof Error ? e.message : "Facebook testi sırasında beklenmeyen hata.",
    });
  } finally {
    if (kapat) await kapat();
    kilitBirak();
    await prisma.$disconnect();
  }
}

const tamMi = process.argv.includes("--tam");
(tamMi ? tamKoridorTaramasiYap() : hizliTestYap()).catch(async (e) => {
  const hataMesaji = e instanceof Error ? e.message : String(e);
  if (tamMi) {
    await durumYaz({ durum: "hata", mesaj: hataMesaji, guncellemeMs: Date.now() }).catch(() => null);
  } else {
    yazdir({ ok: false, hata: hataMesaji });
  }
  await prisma.$disconnect().catch(() => null);
  process.exit(0);
});
