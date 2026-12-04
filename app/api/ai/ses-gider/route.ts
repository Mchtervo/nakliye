import { aiKapaliMi } from "@/lib/ai/istemci";
import { sesGiderOku } from "@/lib/ai/sesGider";
import { sesOkunabilir } from "@/lib/kaynaklar/sesOku";

export const dynamic = "force-dynamic";

const MAX_BOYUT = 3 * 1024 * 1024;

/** Gider formundaki "Sesle söyle": ses → yazı → gider alanları. */
export async function POST(request: Request) {
  if (aiKapaliMi()) return Response.json({ hata: "AI kapalı — elle doldur." }, { status: 503 });
  if (!sesOkunabilir()) return Response.json({ hata: "Ses okuma şu an kapalı — elle doldur." }, { status: 503 });
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ hata: "Ses alınamadı." }, { status: 400 });
  }
  const dosya = form.get("ses");
  if (!(dosya instanceof File) || dosya.size === 0) return Response.json({ hata: "Ses bulunamadı." }, { status: 400 });
  if (dosya.size > MAX_BOYUT) return Response.json({ hata: "Ses çok uzun (en fazla ~1 dakika)." }, { status: 400 });
  try {
    const r = await sesGiderOku(Buffer.from(await dosya.arrayBuffer()), dosya.type || "audio/webm");
    if (!r.yazi) return Response.json({ hata: "Ses anlaşılamadı, tekrar dene." }, { status: 422 });
    return Response.json(r);
  } catch (hata) {
    console.error("[ses-gider]", hata instanceof Error ? hata.message : hata);
    return Response.json({ hata: "Ses okunamadı, elle doldur." }, { status: 502 });
  }
}
