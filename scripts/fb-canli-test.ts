/**
 * Ayarlar > "Şimdi Canlı Test Et" butonu için tek seferlik canlı grup okuma testi.
 * Next.js sunucu sürecini şişirmemek için ayrı Node sürecinde çalışır, JSON çıktı verir.
 */
import { prisma } from "@/lib/prisma";
import {
  FACEBOOK_GRUP,
  FB_KESIF_SORGULARI,
  FbOturumHatasi,
  fbDurumOku,
  fbGruplariAra,
  fbHazirMi,
  fbOturumAc,
  grupGonderileri,
  katilinanGruplar,
} from "@/lib/kaynaklar/facebook";
import { kuyrugunuCoz, mesajlariKuyrugaAl } from "@/lib/kaynaklar/telegramUye";
import { hasatLinkleriniKaydet, linkleriHasatEt } from "@/lib/kaynaklar/linkHasat";
import { alakasizGrupAdiMi, whatsappDavetleriniHasatEt, yukGrubuAdiMi } from "@/lib/kaynaklar/whatsapp";
import { katilimRedSebebi } from "@/lib/bolgeler";

const CIKTI_ETIKET = "__FB_TEST_JSON__";

function yazdir(nesne: { ok: boolean; mesaj?: string; hata?: string }) {
  console.log(`${CIKTI_ETIKET}${JSON.stringify(nesne)}`);
}

async function main() {
  const durum = fbDurumOku();
  if (!durum.tarayiciKurulu) {
    yazdir({ ok: false, hata: "Sunucu tarayıcısı (/home/yukavci/fbtest) kurulu görünmüyor." });
    return;
  }
  if (!durum.oturumKayitli || !fbHazirMi()) {
    yazdir({
      ok: false,
      hata: "Facebook oturum dosyası bulunamadı. Çerezi tekrar yapıştırıp kaydet.",
    });
    return;
  }

  const { sayfa, kapat } = await fbOturumAc();
  try {
    // Kullanıcının elle girdiği grupları hemen eşitle ve öncelik ver
    const uyeGruplari = await katilinanGruplar(sayfa);
    let uyeYukSayisi = 0;
    for (const g of uyeGruplari) {
      const uygun =
        !alakasizGrupAdiMi(g.ad) &&
        !katilimRedSebebi(g.ad) &&
        (yukGrubuAdiMi(g.ad) || /nakliy|y[üu]k|lojistik|t[ıi]r|kamyon|sevkiyat|ta[şs][ıi]ma|garaj|ambar|koop/i.test(g.ad));
      if (uygun) uyeYukSayisi += 1;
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
        update: {
          ad: g.ad.slice(0, 120),
          aktif: uygun,
          durum: uygun ? "AKTIF" : "PASIF",
          oncelik: 80,
          hasatKaynak: "FB üye",
          sonHata: null,
        },
      });
    }

    const adayGruplar = await prisma.ilanKaynagi.findMany({
      where: {
        tur: FACEBOOK_GRUP,
        aktif: true,
        durum: "AKTIF",
        NOT: { hedef: { startsWith: "n8n:" } },
      },
      orderBy: [{ oncelik: "desc" }, { sonTarama: { sort: "asc", nulls: "first" } }],
      take: 4,
      select: { id: true, ad: true, hedef: true },
    });

    // Kayıtlı 4 gruptan açık olan en fazla 3 tanesini okuyup anında AI ile çöz
    let okunanGrup = 0;
    let toplamGonderi = 0;
    let toplamKuyruk = 0;
    let toplamWaDavet = 0;
    let ornekMetin = "";
    const okunanAdlar: string[] = [];

    for (const g of adayGruplar) {
      if (okunanGrup >= 3) break;
      const gonderiler = await grupGonderileri(sayfa, g.hedef, 3);
      if (gonderiler.length === 0) continue;

      okunanGrup += 1;
      okunanAdlar.push(g.ad);
      toplamGonderi += gonderiler.length;
      if (!ornekMetin) {
        ornekMetin = gonderiler[0].metin.replace(/\s+/g, " ").slice(0, 130);
      }

      for (const p of gonderiler) {
        const h = await whatsappDavetleriniHasatEt(p.metin, `FB: ${g.ad.slice(0, 35)}`).catch(
          () => ({ yeni: 0, mevcut: 0 })
        );
        toplamWaDavet += h.yeni;
        const tgLinkler = linkleriHasatEt(p.metin).filter((l) => l.tur === "TME_INVITE");
        if (tgLinkler.length > 0) {
          await hasatLinkleriniKaydet(tgLinkler, { id: g.id, ad: g.ad }).catch(() => null);
        }
      }

      const rapor = await mesajlariKuyrugaAl([
        {
          id: g.id,
          mesajlar: gonderiler.slice(0, 25).map((p) => ({
            mesajId: null,
            metin: p.metin,
            gonderenUserId: null,
            zaman: new Date(),
          })),
        },
      ]);
      toplamKuyruk += rapor.kuyruga;

      await prisma.ilanKaynagi.update({
        where: { id: g.id },
        data: { sonTarama: new Date() },
      });
    }

    if (okunanGrup > 0) {
      let uretilenIlan = 0;
      if (toplamKuyruk > 0) {
        const aiRapor = await kuyrugunuCoz(15, { testModu: true }).catch(() => null);
        uretilenIlan = aiRapor?.yeniIlan ?? 0;
      }
      yazdir({
        ok: true,
        mesaj:
          `Bağlantı süper çalışıyor! (${uyeYukSayisi} üye grup eşitlendi) ` +
          `${okunanGrup} gruptan (${okunanAdlar.slice(0, 2).join(", ")}) ${toplamGonderi} gönderi okundu, ` +
          `${toplamKuyruk} yük adayı işlendi → ${uretilenIlan} yeni ilan Yük Bul ekranına eklendi` +
          `${toplamWaDavet > 0 ? `, ${toplamWaDavet} yeni WhatsApp grubu sıraya alındı` : ""}. ` +
          `Örnek: "${ornekMetin}…"`,
      });
      return;
    }

    // İlk 4 grup özel/kapalı çıktıysa canlı aramayla 1 herkese açık grup bulup oku
    const bulunan = await fbGruplariAra(sayfa, FB_KESIF_SORGULARI[0]);
    const acikGrup = bulunan.find((b) => b.herkeseAcik && yukGrubuAdiMi(b.ad));
    if (acikGrup) {
      const kayit = await prisma.ilanKaynagi.upsert({
        where: { tur_hedef: { tur: FACEBOOK_GRUP, hedef: acikGrup.id } },
        create: {
          tur: FACEBOOK_GRUP,
          hedef: acikGrup.id,
          ad: acikGrup.ad.slice(0, 120),
          uyeSayisi: acikGrup.uyeSayisi,
          aktif: true,
          durum: "AKTIF",
          hasatKaynak: "FB keşif (herkese açık)",
        },
        update: { aktif: true, durum: "AKTIF" },
        select: { id: true, ad: true, hedef: true },
      });
      const gonderiler = await grupGonderileri(sayfa, kayit.hedef, 2);
      if (gonderiler.length > 0) {
        const rapor = await mesajlariKuyrugaAl([
          {
            id: kayit.id,
            mesajlar: gonderiler.slice(0, 15).map((p) => ({
              mesajId: null,
              metin: p.metin,
              gonderenUserId: null,
              zaman: new Date(),
            })),
          },
        ]);
        const ornek = gonderiler[0].metin.replace(/\s+/g, " ").slice(0, 140);
        yazdir({
          ok: true,
          mesaj: `Bağlantı ve otomatik keşif çalışıyor! «${kayit.ad}» grubu bulundu ve girildi: ${gonderiler.length} gönderi okundu, ${rapor.kuyruga} ilan adayı kuyruğa alındı. İlk okunan: "${ornek}…"`,
        });
        return;
      }
    }

    yazdir({
      ok: true,
      mesaj: `Facebook girişi başarılı! Aramada ${bulunan.length} grup görüldü; 20 dk'lık arka plan turu açık grupları okuyup özel gruplara sırayla katılacak.`,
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
    await kapat();
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  yazdir({ ok: false, hata: e instanceof Error ? e.message : String(e) });
  process.exit(0);
});
