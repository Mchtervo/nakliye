/** Client-safe WhatsApp yardımcılar (AI/prisma yok). */

/** 0532 394 41 04 / +90 532... / 090532... / 0090532... → 905323944104 */
export function telefonWaMe(telefon: string | null | undefined): string | null {
  if (!telefon) return null;
  let rakam = telefon.replace(/\D/g, "");
  if (rakam.startsWith("0090") && rakam.length >= 14) rakam = rakam.slice(2);
  else if (rakam.startsWith("090") && rakam.length >= 13) rakam = rakam.slice(1);
  if (rakam.length < 10) return null;
  const e164 = rakam.startsWith("90")
    ? rakam.slice(0, 12)
    : rakam.startsWith("0")
      ? `90${rakam.slice(1, 11)}`
      : `90${rakam.slice(0, 10)}`;
  if (!/^905\d{9}$/.test(e164)) return null;
  return e164;
}

export function whatsappMesajUrl(
  telefon: string | null | undefined,
  metin: string
): string | null {
  const e164 = telefonWaMe(telefon);
  if (!e164) return null;
  const base = `https://wa.me/${e164}`;
  if (!metin.trim()) return base;
  return `${base}?text=${encodeURIComponent(metin)}`;
}

/** Yük ilanı sahibine tek dokunuşla gidecek hazır soru mesajı (patron istedi: fiyat, ton, yer, cins, ödeme). */
export function yukSoruMesaji(cikis: string, varis: string | null): string {
  return [
    `Merhaba, ${cikis}${varis ? ` → ${varis}` : ""} yükü için yazıyorum. Bilgi verebilir misiniz?`,
    "1. Fiyat ne kadar?",
    "2. Kaç ton?",
    "3. Tam olarak nereden yüklenecek?",
    "4. Nereye boşalacak?",
    "5. Yükün cinsi ne?",
    "6. Ödeme peşin mi?",
  ].join("\n");
}
