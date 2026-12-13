/**
 * Nöbetçinin kaynak türüne göre akış denetimi (saf mantık, veritabanına dokunmaz).
 *
 * 12–13.12.2026: WhatsApp hattı 32 saat "BAGLI" göründü ama tek mesaj gelmedi; Facebook
 * her yarım saatte yazdığı için toplam sayaç (ham30) hiç sıfıra düşmedi ve uyarı çıkmadı.
 * Bu yüzden WhatsApp ve Facebook akışı ayrı ayrı sayılır.
 */

export type AkisSorunu = { kod: string; baslik: string; metin: string };

/** WhatsApp sessizlik penceresi (dk). */
export const WA_AKIS_DK = 60;
/** Facebook okuyucu gündüz 30 dk'da bir çalışır; tek tur kaçarsa yanlış alarm olmasın diye 90 dk. */
export const FB_AKIS_DK = 90;
/** Nabız bu kadar dakikadan eskiyse hat "bağlı" sayılmaz. */
const NABIZ_TAZE_DK = 10;

/**
 * En az bir WhatsApp hattı (ana hat ya da whatsapp:2/:3 gibi ek hatlar) şu an BAGLI mı?
 * Bilinçli kapatılmış hat (nabzı yok ya da bayat) akış alarmı üretmesin diye bakılır.
 */
export function waHatBagliVar(nabizlar: { anahtar: string; deger: string }[], simdi = Date.now()): boolean {
  return nabizlar.some((n) => {
    const ad = n.anahtar.replace("daemon_nabiz_", "");
    if (ad !== "whatsapp" && !ad.startsWith("whatsapp:")) return false;
    try {
      const j = JSON.parse(n.deger) as { durum?: string; zaman?: string };
      if (j.durum !== "BAGLI" || !j.zaman) return false;
      const yasDk = (simdi - new Date(j.zaman).getTime()) / 60_000;
      return yasDk >= 0 && yasDk <= NABIZ_TAZE_DK;
    } catch {
      return false;
    }
  });
}

export type AkisGirdi = {
  /** TR saati (0-23) */
  trSaat: number;
  /** En az bir WA hattı BAGLI ve nabzı taze */
  waBagli: boolean;
  /** Son WA_AKIS_DK dakikada WHATSAPP_GRUP kaynaklı ham mesaj sayısı */
  wa: number;
  /** Son FB_AKIS_DK dakikada FACEBOOK_GRUP kaynaklı ham mesaj sayısı */
  fb: number;
  /** Son 24 saatte FACEBOOK_GRUP kaynaklı ham mesaj sayısı (FB hiç çalışmıyorsa susmak için) */
  fb24: number;
};

export function akisSorunlari(g: AkisGirdi): AkisSorunu[] {
  const out: AkisSorunu[] = [];
  const gunduz = g.trSaat >= 8 && g.trSaat < 21;
  // Hat bağlı görünüyor ama mesaj yok: bilinen "offline kuyruk tıkandı" arızası
  if (gunduz && g.waBagli && g.wa === 0) {
    out.push({
      kod: "wa_akis_durdu",
      baslik: "WhatsApp bağlı ama mesaj gelmiyor",
      metin: `Son ${WA_AKIS_DK} dakikada WhatsApp gruplarından hiç mesaj gelmedi, hat ise bağlı görünüyor. Kuyruk takılmış olabilir; hattı yeniden başlatmak gerekebilir.`,
    });
  }
  // FB sabah ilk turları gecikebilir: 10:00'dan önce bakılmaz
  if (g.trSaat >= 10 && g.trSaat < 21 && g.fb24 > 0 && g.fb === 0) {
    out.push({
      kod: "fb_akis_durdu",
      baslik: "Facebook'tan mesaj gelmiyor",
      metin: `Son ${FB_AKIS_DK} dakikada Facebook gruplarından hiç mesaj gelmedi (dün bu saatlerde geliyordu). Okuyucu durmuş ya da hesap doğrulamaya düşmüş olabilir.`,
    });
  }
  return out;
}

/**
 * Uyarı gönderildikten sonra susturma anahtarına yazılacak zaman damgası (ms).
 * Başarılıysa şimdi (tam süre susar). Başarısızsa damga geriye kaydırılır: uyarı
 * `denemeMs` sonra yeniden denenir. Böylece Telegram 403 iken 3 saat sessiz kalınmaz,
 * ama her turda da yeniden istek atılmaz.
 */
export function susturmaDamgasi(basarili: boolean, simdi: number, tekrarMs: number, denemeMs: number): number {
  if (basarili) return simdi;
  return simdi - Math.max(0, tekrarMs - denemeMs);
}

/** Telegram cevabı botun engellendiğini / sohbetin yok olduğunu mu söylüyor? */
export function telegramKanalBozuk(hata: string | null | undefined): boolean {
  if (!hata) return false;
  return /Telegram 403|chat not found|bot was blocked|user is deactivated|bot was kicked/i.test(hata);
}
