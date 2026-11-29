import { sistemAdinaCalistir } from "@/lib/baglam";
import { cronKontrol } from "@/lib/cronGuvenlik";
import { anaPrisma } from "@/lib/prismaAna";
import { FACEBOOK_GRUP } from "@/lib/kaynaklar/facebook";
import { mesajlariKuyrugaAl } from "@/lib/kaynaklar/telegramUye";
import { whatsappDavetleriniHasatEt } from "@/lib/kaynaklar/whatsapp";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type DisKaynakGovde = {
  /** Kaynak adı (ör. "n8n Facebook - Ankara Yük" veya "n8n RSS") */
  kaynakAd?: unknown;
  /** Kaynak anahtarı / URL (aynı kaynağın tek satırda tutulması için) */
  hedef?: unknown;
  /** Tek metin veya metin dizisi */
  metin?: unknown;
  metinler?: unknown;
};

/**
 * Ücretsiz dış otomasyon kapısı (n8n HTTP Request vb.).
 * Authorization: Bearer <AI_CRON_SECRET> veya ?anahtar=<AI_CRON_SECRET> ile korunur.
 * Gelen ham metinleri doğrudan Yük Avcısı kuyruğuna ve WhatsApp davet hasadına sokar.
 */
export async function POST(request: Request) {
  const engel = cronKontrol(request);
  if (engel) return engel;

  let govde: DisKaynakGovde;
  try {
    govde = (await request.json()) as DisKaynakGovde;
  } catch {
    return Response.json({ hata: "Geçersiz JSON gövdesi." }, { status: 400 });
  }

  const hamListe: string[] = [];
  if (typeof govde.metin === "string" && govde.metin.trim()) {
    hamListe.push(govde.metin.trim());
  }
  if (Array.isArray(govde.metinler)) {
    for (const m of govde.metinler) {
      if (typeof m === "string" && m.trim()) hamListe.push(m.trim());
    }
  }

  if (hamListe.length === 0) {
    return Response.json({ hata: "metin veya metinler alanı boş." }, { status: 400 });
  }

  const ad =
    (typeof govde.kaynakAd === "string" && govde.kaynakAd.trim().slice(0, 120)) ||
    "n8n Dış Kaynak";
  const hamHedef =
    (typeof govde.hedef === "string" && govde.hedef.trim().slice(0, 190)) ||
    ad.toLocaleLowerCase("tr-TR").replace(/\s+/g, "-");
  // cron-facebook tarayıcısı yalnız n8n: ile başlamayan gerçek Facebook grup kimliklerini açar
  const hedef = hamHedef.startsWith("n8n:") ? hamHedef : `n8n:${hamHedef}`;

  return sistemAdinaCalistir(async () => {
    const kaynak = await anaPrisma.ilanKaynagi.upsert({
      where: { tur_hedef: { tur: FACEBOOK_GRUP, hedef } },
      create: {
        tur: FACEBOOK_GRUP,
        hedef,
        ad,
        aktif: true,
        durum: "AKTIF",
        hasatKaynak: "n8n",
        sonTarama: new Date(),
      },
      update: {
        ad,
        hasatKaynak: "n8n",
        sonTarama: new Date(),
      },
      select: { id: true, aktif: true },
    });

    if (!kaynak.aktif) {
      return Response.json({ atlandi: true, sebep: "Kaynak panelden duraklatılmış." });
    }

    let yeniDavet = 0;
    for (const m of hamListe.slice(0, 100)) {
      const h = await whatsappDavetleriniHasatEt(m, ad).catch(() => ({ yeni: 0, mevcut: 0 }));
      yeniDavet += h.yeni;
    }

    const rapor = await mesajlariKuyrugaAl([
      {
        id: kaynak.id,
        mesajlar: hamListe.slice(0, 100).map((metin) => ({
          mesajId: null,
          metin,
          gonderenUserId: null,
          zaman: new Date(),
        })),
      },
    ]);

    return Response.json({
      ok: true,
      kaynakId: kaynak.id,
      alinan: rapor.alinan,
      kuyruga: rapor.kuyruga,
      yeniWhatsappDaveti: yeniDavet,
    });
  });
}
