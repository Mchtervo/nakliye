/**
 * Bir telefon tek hesabın bildirimini alır. Aynı telefonda iki hesaba girilince kayıt ikisinde de
 * kalıyordu: aracı Ankara'da olan yönetici, konumu Kocaeli olan üyenin yük bildirimlerini de alıyordu (23.12).
 */
import { anaPrisma, uyeIstemcisi } from "@/lib/prismaAna";

/** Cihazı `sahipUyeId` (null = yönetici) dışındaki bütün hesaplardan siler. Dönüş: silinen kayıt. */
export async function cihaziDigerHesaplardanCikar(endpoint: string, sahipUyeId: number | null): Promise<number> {
  const uyeler = await anaPrisma.uye.findMany({ select: { id: true } });
  const hesaplar = uyeler.filter((u) => u.id !== sahipUyeId).map((u) => uyeIstemcisi(u.id));
  if (sahipUyeId !== null) hesaplar.push(anaPrisma);
  // Bir hesabın şeması henüz kurulmamış olabilir: o hata kaydı engellemesin
  const sonuc = await Promise.allSettled(hesaplar.map((h) => h.pushAbone.deleteMany({ where: { endpoint } })));
  return sonuc.reduce((t, r) => t + (r.status === "fulfilled" ? r.value.count : 0), 0);
}
