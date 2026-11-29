import FirmalarGorunum from "@/components/kasa/FirmalarGorunum";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function FirmalarSayfasi() {
  const firmalar = await prisma.firma.findMany({
    include: { yukler: { include: { odemeler: true } } },
    orderBy: { ad: "asc" },
  });

  const liste = firmalar.map((f) => {
    const anlasilan = f.yukler.reduce((t, y) => t + y.toplamTutar, 0);
    const odenen = f.yukler.reduce((t, y) => t + y.odemeler.reduce((o, p) => o + p.tutar, 0), 0);
    const acikYuk = f.yukler.filter((y) => y.toplamTutar - y.odemeler.reduce((s, p) => s + p.tutar, 0) > 0).length;
    return {
      id: f.id,
      ad: f.ad,
      telefon: f.telefon,
      vergiNo: f.vergiNo,
      yukSayisi: f.yukler.length,
      acikYuk,
      anlasilan,
      kalan: Math.max(0, anlasilan - odenen),
    };
  });

  // En çok seferi olanlar üste, aynı sayıda alfabetik
  liste.sort((a, b) => b.yukSayisi - a.yukSayisi || a.ad.localeCompare(b.ad, "tr"));

  return <FirmalarGorunum firmalar={liste} />;
}
