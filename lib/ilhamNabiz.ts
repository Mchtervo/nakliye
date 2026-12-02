/**
 * Peri'ye "gerçek dertler": Yük Avcısı'nın son 24 saatlik nabzı (sunucudaki canlı veri).
 * Peri araştırmayı tahmine değil, bugünkü gerçek soruna yöneltsin diye kısa özet üretir.
 */
import { prisma } from "@/lib/prisma";

export async function yukAvcisiNabzi(): Promise<string> {
  const s = new Date(Date.now() - 24 * 3600e3);
  const [ham, islenen, hatalar, ilan, cagri, maliyet] = await Promise.all([
    prisma.hamMesaj.count({ where: { createdAt: { gte: s } } }),
    prisma.hamMesaj.count({ where: { createdAt: { gte: s }, islendi: true, hata: null } }),
    prisma.hamMesaj.groupBy({ by: ["hata"], where: { createdAt: { gte: s }, hata: { not: null } }, _count: true, orderBy: { _count: { hata: "desc" } }, take: 6 }),
    prisma.yukIlani.count({ where: { createdAt: { gte: s } } }),
    prisma.aiCagri.count({ where: { zaman: { gte: s } } }),
    prisma.aiCagri.aggregate({ where: { zaman: { gte: s } }, _sum: { maliyetMikro: true } }),
  ]);
  const usd = ((maliyet._sum?.maliyetMikro ?? 0) / 1e6).toFixed(2);
  const hataSatir = hatalar.map((h) => `  - ${String(h.hata).slice(0, 90)}: ${h._count}`).join("\n");
  return [
    `Yük Avcısı — son 24 saat (canlı):`,
    `- Gruplardan gelen ham mesaj: ${ham}; sorunsuz işlenen: ${islenen}; panele düşen yük ilanı: ${ilan}`,
    `- Yapay zekâ çağrısı: ${cagri}; maliyet: $${usd}`,
    hataSatir ? `- En sık eleme / hata sebepleri:\n${hataSatir}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
