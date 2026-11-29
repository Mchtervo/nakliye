import { aktifBaglam } from "@/lib/baglam";
import { prisma } from "@/lib/prisma";
import {
  FACEBOOK_GRUP,
  FB_KESIF_SORGULARI,
  FbOturumHatasi,
  fbGruplariAra,
  fbHazirMi,
  fbOturumAc,
  grupGonderileri,
} from "@/lib/kaynaklar/facebook";
import { mesajlariKuyrugaAl } from "@/lib/kaynaklar/telegramUye";
import { whatsappDavetleriniHasatEt, yukGrubuAdiMi } from "@/lib/kaynaklar/whatsapp";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Yönetici için tek tıkla canlı Facebook bağlantı + grup okuma testi.
 * Kayıtlı 1 aktif grubu (yoksa aramadan bulduğu ilk herkese açık yük grubunu) açıp gönderi çeker.
 */
export async function POST() {
  if ((await aktifBaglam()).rol !== "admin") {
    return Response.json({ hata: "Yetki yok." }, { status: 403 });
  }
  if (!fbHazirMi()) {
    return Response.json(
      { hata: "Facebook oturumu kayıtlı değil. Önce bağımsız yedek hesabın çerezini yapıştırıp kaydet." },
      { status: 400 }
    );
  }

  const { sayfa, kapat } = await fbOturumAc();
  try {
    let hedefGrup = await prisma.ilanKaynagi.findFirst({
      where: {
        tur: FACEBOOK_GRUP,
        aktif: true,
        durum: "AKTIF",
        NOT: { hedef: { startsWith: "n8n:" } },
      },
      orderBy: [{ sonTarama: { sort: "desc", nulls: "last" } }, { id: "asc" }],
      select: { id: true, ad: true, hedef: true },
    });

    let kesifSayisi = 0;
    if (!hedefGrup) {
      const bulunan = await fbGruplariAra(sayfa, FB_KESIF_SORGULARI[0]);
      const acikYuk = bulunan.find((g) => g.herkeseAcik && yukGrubuAdiMi(g.ad));
      kesifSayisi = bulunan.length;
      if (acikYuk) {
        hedefGrup = await prisma.ilanKaynagi.upsert({
          where: { tur_hedef: { tur: FACEBOOK_GRUP, hedef: acikYuk.id } },
          create: {
            tur: FACEBOOK_GRUP,
            hedef: acikYuk.id,
            ad: acikYuk.ad.slice(0, 120),
            uyeSayisi: acikYuk.uyeSayisi,
            aktif: true,
            durum: "AKTIF",
            hasatKaynak: "FB keşif (herkese açık)",
          },
          update: { aktif: true, durum: "AKTIF" },
          select: { id: true, ad: true, hedef: true },
        });
      }
    }

    if (!hedefGrup) {
      return Response.json({
        ok: true,
        mesaj: `Facebook girişi başarılı (${kesifSayisi} grup tarandı), henüz açık grup seçilemedi — 20 dk'lık turda devam edecek.`,
      });
    }

    // Denemede 3 farklı gruba kadar bak (ilk grup özel/kapalı çıkarsa sonrakini dene)
    const adayGruplar = await prisma.ilanKaynagi.findMany({
      where: {
        tur: FACEBOOK_GRUP,
        aktif: true,
        durum: "AKTIF",
        NOT: { hedef: { startsWith: "n8n:" } },
      },
      take: 3,
      select: { id: true, ad: true, hedef: true },
    });

    for (const g of adayGruplar.length > 0 ? adayGruplar : [hedefGrup]) {
      const gonderiler = await grupGonderileri(sayfa, g.hedef, 2);
      if (gonderiler.length === 0) continue;

      let waDavet = 0;
      for (const p of gonderiler) {
        const h = await whatsappDavetleriniHasatEt(p.metin, `FB Test: ${g.ad.slice(0, 35)}`).catch(() => ({
          yeni: 0,
          mevcut: 0,
        }));
        waDavet += h.yeni;
      }

      const rapor = await mesajlariKuyrugaAl([
        {
          id: g.id,
          mesajlar: gonderiler.slice(0, 15).map((p) => ({
            mesajId: null,
            metin: p.metin,
            gonderenUserId: null,
            zaman: new Date(),
          })),
        },
      ]);

      await prisma.ilanKaynagi.update({
        where: { id: g.id },
        data: { sonTarama: new Date() },
      });

      const ornek = gonderiler[0].metin.replace(/\s+/g, " ").slice(0, 140);
      return Response.json({
        ok: true,
        mesaj: `Bağlantı çalışıyor! «${g.ad}» grubuna girildi: ${gonderiler.length} gönderi okundu, ${rapor.kuyruga} ilan adayı kuyruğa alındı${waDavet > 0 ? `, ${waDavet} yeni WhatsApp grup linki bulundu` : ""}. Örnek: "${ornek}…"`,
      });
    }

    return Response.json({
      ok: true,
      mesaj:
        "Facebook girişi başarılı! Denenen ilk 3 grup özel (üyelik onayı bekliyor); sistem otomatik olarak herkese açık grupları keşfedip özel gruplara sırayla katılacak.",
    });
  } catch (e) {
    if (e instanceof FbOturumHatasi) {
      return Response.json({ hata: e.message }, { status: 400 });
    }
    return Response.json(
      { hata: e instanceof Error ? e.message : "Facebook testi sırasında hata oluştu." },
      { status: 500 }
    );
  } finally {
    await kapat();
  }
}
