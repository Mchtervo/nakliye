import QRCode from "qrcode";
import { aktifBaglam } from "@/lib/baglam";
import { prisma } from "@/lib/prisma";
import { WA_QR_ANAHTAR } from "@/lib/kaynaklar/daemonNabiz";

export const dynamic = "force-dynamic";

/** WhatsApp eşleme QR'ı (yalnız yönetici). WhatsApp QR'ı ~20 sn'de bir yeniler; 70 sn'den eskisi geçersiz. */
export async function GET() {
  if ((await aktifBaglam()).rol !== "admin") return new Response("Yetki yok", { status: 403 });
  const k = await prisma.ayar.findUnique({ where: { anahtar: WA_QR_ANAHTAR } });
  let qr = "";
  try {
    const j = k ? (JSON.parse(k.deger) as { qr?: string; zaman?: number }) : {};
    if (j.qr && j.zaman && Date.now() - j.zaman < 70_000) qr = j.qr;
  } catch {
    qr = "";
  }
  if (!qr) return new Response("QR yok", { status: 404, headers: { "Cache-Control": "no-store" } });
  const svg = await QRCode.toString(qr, { type: "svg", margin: 2, errorCorrectionLevel: "L" });
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "no-store" } });
}
