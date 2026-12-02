import { aktifBaglam } from "@/lib/baglam";
import { periAboneEkle, periAboneSil } from "@/lib/ilham";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

async function yonetici() {
  const b = await aktifBaglam().catch(() => null);
  return b?.rol === "admin";
}

/** İlham Perisi bildirim aboneliği (Nakliye'nin aboneliklerinden ayrı dosyada). */
export async function POST(req: Request) {
  if (!(await yonetici())) return Response.json({ hata: "Yetki yok." }, { status: 403 });
  const g = (await req.json().catch(() => null)) as { endpoint?: string; keys?: { p256dh?: string; auth?: string }; cihaz?: string } | null;
  if (!g?.endpoint || !g.keys?.p256dh || !g.keys.auth) return Response.json({ hata: "Abonelik eksik." }, { status: 400 });
  await periAboneEkle({ endpoint: g.endpoint, keys: { p256dh: g.keys.p256dh, auth: g.keys.auth }, cihaz: g.cihaz?.slice(0, 120) });
  // Aynı cihaz Nakliye listesindeyse çıkar: Peri'ye yük bildirimi düşmesin
  await prisma.pushAbone.deleteMany({ where: { endpoint: g.endpoint } }).catch(() => null);
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  if (!(await yonetici())) return Response.json({ hata: "Yetki yok." }, { status: 403 });
  const endpoint = new URL(req.url).searchParams.get("endpoint");
  if (endpoint) await periAboneSil(endpoint);
  return Response.json({ ok: true });
}
