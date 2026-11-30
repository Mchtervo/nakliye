/**
 * Yazısız fotoğraf ilanları (ekran görüntüsü, kâğıt, Excel tablosu) → metin.
 * EVREN OCR (dots-ocr, ücretsiz); olmazsa EVREN qwen3-vl-30b; son yedek NVIDIA.
 * Kapatmak: FOTO_OKU=0. Günlük tavan: FOTO_GUNLUK_LIMIT (varsayılan 1200).
 */
const EVREN_KOK = "https://evren-llmapi.ssyz.org.tr/v1";
const ZAMAN_ASIMI_MS = 30_000;
/** Masaüstü PNG ekran görüntüleri ve belge görselleri için 8 MB tavan. */
export const FOTO_MAX_BAYT = 8 * 1024 * 1024;

export const VLM_TABLO_PROMPTU =
  "Görseldeki nakliye/yük ilanı veya tablosundaki tüm yazıları eksiksiz çıkar. " +
  "Tablo varsa üstteki ortak başlığı/çıkış ilini koru, her yatay tablo satırını tek satırda " +
  "'Çıkış - Varış Araç Tonaj Fiyat' şeklinde yan yana yaz (sütunları alt satıra bölme, | kullanma), " +
  "en alttaki veya üstteki tüm telefon numaralarını eksiksiz yaz. Yazı yoksa boş bırak.";

let gun = "";
let adet = 0;
let ardisikHata = 0;
let duraklatBitis = 0;

function bugun(): string {
  return new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
}

/** HTML tablo etiketlerini, düşünme bloklarını ve Markdown | sütunlarını tek satırda düzleştirir. */
export function ocrTabloDuzlestir(ham: string | null | undefined): string {
  if (!ham) return "";
  const s = ham
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<\/tr\s*>|<br\s*\/?>/gi, "\n")
    .replace(/<\/t[dh]\s*>/gi, " - ")
    .replace(/<[^>]+>/g, " ");

  const satirlar = s
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^\|?[\s\-:|]+\|?$/.test(l))
    .map((l) => {
      if (!l.includes("|")) return l.replace(/\s{2,}/g, " ").trim();
      return l
        .replace(/^\|+|\|+$/g, "")
        .split("|")
        .map((h) => h.trim())
        .filter(Boolean)
        .join(" - ");
    })
    .filter(Boolean);

  return satirlar.join("\n").trim();
}

/** Fotoğraf okuma açık ve bugünkü tavan dolmadı mı? */
export function fotoOkunabilir(): boolean {
  if (process.env.FOTO_OKU === "0") return false;
  if (!process.env.EVREN_API_KEY && !process.env.NVIDIA_API_KEY) return false;
  if (Date.now() < duraklatBitis) return false;
  if (gun !== bugun()) {
    gun = bugun();
    adet = 0;
  }
  const tavan = Number(process.env.FOTO_GUNLUK_LIMIT) || 1200;
  return adet < tavan;
}

export function fotoSayac(): { gun: string; adet: number } {
  return { gun, adet };
}

async function evren(yol: string, govde: unknown): Promise<unknown> {
  const r = await fetch(`${EVREN_KOK}/${yol}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.EVREN_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(govde),
    signal: AbortSignal.timeout(ZAMAN_ASIMI_MS),
  });
  if (!r.ok) throw new Error(`EVREN ${yol} ${r.status}: ${(await r.text()).slice(0, 120)}`);
  return r.json();
}

/** Fotoğraftaki yazı; yazı yoksa null. Ağ/API hatasında hata fırlatır ki çağıran null önbelleklemesin. */
export async function fotoMetni(foto: Buffer, mime = "image/jpeg"): Promise<string | null> {
  if (!fotoOkunabilir()) return null;
  const url = `data:${mime};base64,${foto.toString("base64")}`;
  let metin: string | null = null;
  if (!process.env.EVREN_API_KEY) {
    const { nvidiaGorselMetni } = await import("@/lib/ai/nvidia");
    metin = await nvidiaGorselMetni(url);
    adet += 1;
    const temiz = ocrTabloDuzlestir(metin);
    return temiz.length >= 10 ? temiz : null;
  }
  try {
    const j = (await evren("ocr", { model: "dots-ocr", image: url })) as { text?: string };
    metin = j.text ?? null;
    adet += 1;
  } catch {
    try {
      const j = (await evren("chat/completions", {
        model: "qwen3-vl-30b",
        max_tokens: 3000,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: VLM_TABLO_PROMPTU },
              { type: "image_url", image_url: { url } },
            ],
          },
        ],
      })) as { choices?: { message?: { content?: string | null } }[] };
      metin = j.choices?.[0]?.message?.content ?? null;
      adet += 1;
    } catch (e) {
      // Son yedek: NVIDIA görsel modeli
      try {
        const { nvidiaGorselMetni } = await import("@/lib/ai/nvidia");
        metin = await nvidiaGorselMetni(url);
      } catch {
        metin = null;
      }
      if (metin !== null) {
        adet += 1;
        ardisikHata = 0;
        const temiz = ocrTabloDuzlestir(metin);
        return temiz.length >= 10 ? temiz : null;
      }
      ardisikHata += 1;
      if (ardisikHata >= 3) {
        duraklatBitis = Date.now() + 5 * 60 * 1000;
        ardisikHata = 0;
      }
      throw e;
    }
  }
  ardisikHata = 0;
  const temiz = ocrTabloDuzlestir(metin);
  return temiz.length >= 10 ? temiz : null;
}
