import {
  WEB_SITELER,
  siteKaynaginiGarantiEt,
} from "@/lib/kaynaklar/siteler/kayit";
import {
  bilinenDavetleriYaz,
  eskiWhatsappHasatiniTasi,
} from "@/lib/kaynaklar/whatsapp";

let sonBakim = 0;

/** Ayarlar açılışında saatte en fazla bir kez kaynak senkron bakımı yapar. */
export async function ayarlarBakimGaranti(): Promise<void> {
  if (Date.now() - sonBakim <= 60 * 60 * 1000) return;
  sonBakim = Date.now();
  try {
    await Promise.all([
      ...WEB_SITELER.map((s) => siteKaynaginiGarantiEt(s)),
      eskiWhatsappHasatiniTasi().then(() => bilinenDavetleriYaz()),
    ]);
  } catch (e) {
    sonBakim = 0;
    console.error("[ayarlar] bakım", e);
  }
}
