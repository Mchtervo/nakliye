import { aiJson, aiSertDurdurma } from "@/lib/ai/istemci";
import { MODEL_HIZLI } from "@/lib/ai/modeller";
import { claudeAnahtariVar } from "@/lib/ai/claude";
import { FIS_SEMASI, type FisCikti } from "@/lib/ai/semalar";
import { GIDER_KATEGORILERI, gecerliKategoriMi } from "@/lib/sabitler";
import { sesMetni } from "@/lib/kaynaklar/sesOku";

const KATEGORI_IPUCLARI = GIDER_KATEGORILERI.filter((k) => !k.eski)
  .map((k) => `- ${k.kod}: ${k.ad}${k.ipuclari?.length ? ` (${k.ipuclari.join(", ")})` : ""}`)
  .join("\n");

function sistem(bugun: string) {
  return `Sen bir Türk tır sahibinin gider defterine yazan asistansın. Şoför ya da patron gideri SESLE söyledi; konuşmanın yazıya dökülmüş hâlini alıp alanlara çevir.
Kurallar:
- Bugünün tarihi ${bugun}. "dün", "evvelsi gün", "pazartesi" gibi ifadeleri buna göre YYYY-MM-DD'ye çevir; tarih söylenmediyse null.
- toplamTutarTl: söylenen tutar (TL, sayı). "dört bin beş yüz" = 4500, "4,5 bin" = 4500. Tutar yoksa okunabildi=false.
- firmaAdi: söylenen yer/firma/istasyon adı (ör. "Shell", "Bolu'daki Opet"); yoksa null.
- litre: yakıtta söylenen litre; yoksa null.
- KDV söylenmediyse kdvTutarTl null, kdvDahilMi true.
- aciklama: kısa not (yer, plaka, ne alındı); uydurma.
- Konuşma gider değilse ya da anlaşılmıyorsa okunabildi=false.

Gider türleri:
${KATEGORI_IPUCLARI}`;
}

export type SesGiderSonucu = { yazi: string; sonuc: FisCikti | null };

/** Sesli gider notunu yazıya çevirip gider alanlarını çıkarır. */
export async function sesGiderOku(veri: Buffer, mime: string): Promise<SesGiderSonucu> {
  const yazi = await sesMetni(veri, mime);
  if (!yazi) return { yazi: "", sonuc: null };
  const bugun = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
  const modeller = [...(claudeAnahtariVar() ? ["claude:claude-haiku-5-5"] : []), MODEL_HIZLI].filter(
    (m, i, a) => a.indexOf(m) === i
  );
  let sonHata: unknown = null;
  for (const model of modeller) {
    try {
      const sonuc = await aiJson<FisCikti>({
        model,
        sistem: sistem(bugun),
        metin: `Söylenen: "${yazi}"`,
        semaAdi: "ses_gider",
        sema: FIS_SEMASI,
        caba: "low",
        maxCikti: 600,
        kaynak: "sesGider",
      });
      return { yazi, sonuc: gecerliKategoriMi(sonuc.kategori) ? sonuc : { ...sonuc, kategori: "DIGER" } };
    } catch (e) {
      if (aiSertDurdurma(e) && model === MODEL_HIZLI) throw e;
      sonHata = e;
    }
  }
  throw sonHata instanceof Error ? sonHata : new Error("Ses anlaşılamadı.");
}
