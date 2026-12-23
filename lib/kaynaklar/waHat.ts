/**
 * Birden çok WhatsApp okuyucu numarası ("hat"). Her hat ayrı systemd servisi + ayrı oturum klasörü:
 *   WA_HAT=""  → eski/ana numara (anahtarlar eski adıyla)
 *   WA_HAT="2" → ikinci numara (anahtarlar "…:2")
 * Katılım sayacı, ısınma, kısıt zamanı, nabız ve üyelik listesi hat başına ayrı tutulur;
 * böylece bir numara kısıtlanınca öbürü etkilenmez.
 */
export const WA_HAT = (process.env.WA_HAT || "").trim();

/** Hat'a özel ayar anahtarı. Ana hatta eski ad korunur. */
export function hatAnahtari(anahtar: string, hat: string = WA_HAT): string {
  return hat ? `${anahtar}:${hat}` : anahtar;
}

/** Kullanıcıya gösterilecek ad: "WhatsApp" / "WhatsApp 2". */
export function hatAdi(hat: string = WA_HAT): string {
  return hat ? `WhatsApp ${hat}` : "WhatsApp";
}

/** Her hat grup üyeliklerini buraya yazar; "üyeliği bitti" kararı tüm hatların birleşimine göre verilir. */
export const WA_UYELIK_ANAHTAR = "wa_uyelik";
/** Hat başına {jid: girdiğimiz an}. Adı "wa_uyelik" ile BAŞLAMAZ: üyelik okuyan sorgular önekle arar. */
export const WA_GIRIS_ANAHTAR = "wa_giris_zamani";
