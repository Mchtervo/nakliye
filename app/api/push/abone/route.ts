import { prisma } from "@/lib/prisma";
import { AYAR_ANAHTARLARI, ayarYaz } from "@/lib/ayarlar";
import { aktifBaglam } from "@/lib/baglam";
import { pushAcikAnahtar } from "@/lib/bildirim/push";
import { cihaziDigerHesaplardanCikar } from "@/lib/bildirim/pushSahip";

export const dynamic = "force-dynamic";

export async function GET() {
  const aboneSayisi = await prisma.pushAbone.count();
  return Response.json({
    acikAnahtar: pushAcikAnahtar(),
    aboneSayisi,
  });
}

type AbonelikGovdesi = {
  endpoint?: string;
  keys?: { p256dh?: string; auth?: string };
  cihaz?: string;
};

export async function POST(request: Request) {
  // İlham Perisi (peri.<alan>) Nakliye bildirimlerine abone olamaz — ayrı uygulama
  if ((request.headers.get("host") ?? "").startsWith("peri.")) {
    return Response.json({ hata: "İlham Perisi'nin bildirimi ayrıdır." }, { status: 400 });
  }
  let govde: AbonelikGovdesi;
  try {
    govde = (await request.json()) as AbonelikGovdesi;
  } catch {
    return Response.json({ hata: "Geçersiz istek." }, { status: 400 });
  }

  const { endpoint, keys } = govde;
  // İlham Perisi'ne kayıtlı cihaz Nakliye bildirimine eklenemez (ayrı uygulama)
  if (endpoint) {
    const { periAboneleri } = await import("@/lib/ilham");
    if ((await periAboneleri()).some((x) => x.endpoint === endpoint)) {
      return Response.json({ hata: "Bu cihaz İlham Perisi'ne kayıtlı." }, { status: 400 });
    }
  }
  if (!endpoint || !keys?.p256dh || !keys.auth) {
    return Response.json({ hata: "Abonelik bilgisi eksik." }, { status: 400 });
  }

  // Yönetici üye ekranına bakarken kendi telefonu üyenin bildirimlerine kaydolmasın
  const baglam = await aktifBaglam();
  if (baglam.yoneticiGoruyor) {
    return Response.json({ hata: "Üye görünümünde bildirim açılamaz." }, { status: 400 });
  }
  const kayitli = await prisma.pushAbone.findUnique({ where: { endpoint }, select: { id: true } });

  await prisma.pushAbone.upsert({
    where: { endpoint },
    create: {
      endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
      cihaz: govde.cihaz?.slice(0, 120) || null,
    },
    update: { p256dh: keys.p256dh, auth: keys.auth },
  });

  // Bir telefon tek hesaba ait: bu hesaba yeni geçtiyse önceki hesabın bildirimleri kesilir
  if (!kayitli) await cihaziDigerHesaplardanCikar(endpoint, baglam.uyeId);

  // Cihaz abone olunca tercih de açık olsun — aksi halde gönderim atlanır.
  await ayarYaz(AYAR_ANAHTARLARI.bildirimPush, "1");

  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  const endpoint = new URL(request.url).searchParams.get("endpoint");
  if (!endpoint) {
    return Response.json({ hata: "endpoint gerekli." }, { status: 400 });
  }
  await prisma.pushAbone.deleteMany({ where: { endpoint } });
  return Response.json({ ok: true });
}
