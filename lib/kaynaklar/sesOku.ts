/**
 * Gruplardaki SESLİ ilanları yazıya çevirir (EVREN qwen3-asr-1.7b, ücretsiz; Türkçe ~1 sn).
 * 04.12.2026 deneme: "Gebze'den Ankara'ya … 22 ton, fiyat 35 bin, 0532 412 23 45" doğru çıktı; ogg/opus kabul ediyor.
 * Kapatmak: SES_OKU=0. Günlük tavan: SES_GUNLUK_LIMIT (varsayılan 600). En uzun ses: SES_MAX_SN (varsayılan 120).
 */
const EVREN_KOK = "https://evren-llmapi.ssyz.org.tr/v1";
export const SES_MAX_BAYT = 4 * 1024 * 1024;
export const SES_MAX_SN = Number(process.env.SES_MAX_SN) || 120;

let gun = "";
let adet = 0;
let duraklatBitis = 0;
const bugun = () => new Date().toISOString().slice(0, 10);

export function sesOkunabilir(): boolean {
  if (process.env.SES_OKU === "0") return false;
  if (!process.env.EVREN_API_KEY) return false;
  if (Date.now() < duraklatBitis) return false;
  if (gun !== bugun()) {
    gun = bugun();
    adet = 0;
  }
  return adet < (Number(process.env.SES_GUNLUK_LIMIT) || 600);
}

export function sesSayac(): { gun: string; adet: number } {
  return { gun, adet };
}

/** Sesi yazıya çevirir; konuşma yoksa / çok kısaysa null. Hata fırlatır (çağıran sayar). */
export async function sesMetni(veri: Buffer, mime = "audio/ogg"): Promise<string | null> {
  adet += 1;
  const f = new FormData();
  const uzanti = mime.includes("webm")
    ? "webm"
    : mime.includes("mp4") || mime.includes("m4a") || mime.includes("aac")
      ? "m4a"
      : mime.includes("mpeg")
        ? "mp3"
        : mime.includes("wav")
          ? "wav"
          : "ogg";
  f.append("file", new Blob([new Uint8Array(veri)], { type: mime.split(";")[0] }), `ses.${uzanti}`);
  f.append("model", "qwen3-asr-1.7b");
  f.append("language", "tr");
  const r = await fetch(`${EVREN_KOK}/audio/transcriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.EVREN_API_KEY}` },
    body: f,
    signal: AbortSignal.timeout(45_000),
  });
  if (r.status === 429 || r.status >= 500) {
    duraklatBitis = Date.now() + 5 * 60 * 1000;
    throw new Error(`EVREN ses ${r.status} — 5 dk mola`);
  }
  if (!r.ok) throw new Error(`EVREN ses ${r.status}: ${(await r.text()).slice(0, 120)}`);
  const j = (await r.json()) as { text?: string };
  const yazi = (j.text || "").trim();
  return yazi.length >= 8 ? yazi : null;
}
