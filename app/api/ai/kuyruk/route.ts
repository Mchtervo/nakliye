import { revalidatePath } from "next/cache";
import { aiKapaliMi } from "@/lib/ai/istemci";
import { sistemAdinaCalistir } from "@/lib/baglam";
import { cronKontrol } from "@/lib/cronGuvenlik";
import { kuyrugaBakim, kuyrugunuCoz } from "@/lib/kaynaklar/telegramUye";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Ham mesaj kuyruğunu AI ile çözümler.
 * Okuma işinden ayrı tutulur; böylece her iki taraf da kısa sürer.
 */
async function calistir(request: Request) {
  const engel = cronKontrol(request);
  if (engel) return engel;

  if (aiKapaliMi()) {
    return Response.json({
      hata: "AI_KAPALI=true — kuyruk API atlandı.",
      islenen: 0,
    });
  }

  const limit = Number(new URL(request.url).searchParams.get("limit") || 25);

  try {
    const rapor = await sistemAdinaCalistir(async () => {
      const r = await kuyrugunuCoz(Number.isFinite(limit) ? limit : 25);
      if (r.kalan === 0) await kuyrugaBakim();
      return r;
    });
    if (rapor.yeniIlan > 0) {
      revalidatePath("/ai/yukler");
      revalidatePath("/ai/donus");
      revalidatePath("/ai");
      revalidatePath("/");
    }
    return Response.json(rapor);
  } catch (hata) {
    const mesaj = hata instanceof Error ? hata.message : "Kuyruk işlenemedi.";
    console.error("[ai-kuyruk]", mesaj);
    return Response.json({ hata: mesaj }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return calistir(request);
}

export async function POST(request: Request) {
  return calistir(request);
}
