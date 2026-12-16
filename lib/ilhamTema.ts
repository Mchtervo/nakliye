/**
 * İlham Perisi konuları (temalar): her fikir tek bir ana konuya bağlanır.
 * Model "tema" alanını bu listeden seçer; seçmezse / eski kayıtlarda kelimelerden bulunur.
 */

/** Türkçe güvenli küçük harf + aksan atma ("OpenAI" → "openai", "Düğün" → "dugun"). */
export function norm(s: string): string {
  return s
    .replace(/İ/g, "i")
    .replace(/I/g, "i")
    .toLowerCase()
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

const kacir = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const desenler = new Map<string, RegExp>();
/** Kelime başından eşleşir ("sora" → "sora 2" evet, "sorar" hayır; 3 harf ve altı tam kelime). */
export function kelimeVar(normMetin: string, kelime: string): boolean {
  let d = desenler.get(kelime);
  if (!d) {
    const k = kacir(norm(kelime));
    d = new RegExp(`(^|[^a-z0-9])${k}${k.length <= 4 ? "(?![a-z0-9])" : ""}`);
    desenler.set(kelime, d);
  }
  return d.test(normMetin);
}

export type IlhamTema = { kod: string; ad: string; renk: string; kelimeler: string[] };

export const TEMALAR: IlhamTema[] = [
  { kod: "sesli-asistan", ad: "Sesli asistan & AI çalışan", renk: "#0ea5e9", kelimeler: ["vapi", "retell", "elevenlabs", "voice agent", "voice ai", "sesli", "telefon", "receptionist", "call center", "cagri", "livekit", "twilio", "ai employee", "ai calisan", "resepsiyon"] },
  { kod: "ai-video", ad: "Yapay zekâ ile video", renk: "#e11d48", kelimeler: ["kling", "veo", "sora", "runway", "seedance", "hailuo", "higgsfield", "wan", "heygen", "avatar", "text-to-video", "video uretim", "reklam filmi", "ugc"] },
  { kod: "kodla-video", ad: "Kodla video & animasyon", renk: "#f97316", kelimeler: ["remotion", "hyperframes", "motion graphic", "animasyon", "animation", "after effects", "gsap", "ffmpeg", "reels", "shorts", "kurgu", "altyazi", "caption"] },
  { kod: "gorsel", ad: "Görsel & tasarım", renk: "#a855f7", kelimeler: ["midjourney", "flux", "nano banana", "imagen", "comfyui", "gorsel", "image gen", "logo", "tasarim", "design", "figma", "thumbnail", "ui"] },
  { kod: "claude-code", ad: "Claude Code & kod araçları", renk: "#d97706", kelimeler: ["claude code", "skill", "mcp", "subagent", "hook", "cursor", "codex", "coding agent", "vibe coding", "plugin", "cli"] },
  { kod: "model-haber", ad: "Yeni modeller & güncellemeler", renk: "#2563eb", kelimeler: ["changelog", "release", "surum", "guncelleme", "launch", "gpt-5", "gemini", "opus", "sonnet", "deepseek", "qwen", "grok", "benchmark", "yeni model"] },
  { kod: "otomasyon", ad: "Otomasyon & ajanlar", renk: "#0d9488", kelimeler: ["n8n", "zapier", "make.com", "workflow", "is akisi", "agent", "ajan", "otomasyon", "automation", "scraping", "scraper", "crawl", "rpa"] },
  { kod: "satis-sosyal", ad: "Satış & sosyal medya", renk: "#db2777", kelimeler: ["instagram", "dm", "whatsapp", "crm", "satis", "sales", "lead", "musteri", "reklam", "ads", "marketing", "pazarlama", "tiktok", "teklif"] },
  { kod: "lojistik", ad: "Nakliye & lojistik", renk: "#1e3a8a", kelimeler: ["yuk", "freight", "lojistik", "logistics", "fleet", "truck", "tir", "kargo", "shipping", "nakliye", "load board", "broker"] },
  { kod: "arac-kiralama", ad: "Araç kiralama", renk: "#7c3aed", kelimeler: ["car rental", "arac kiralama", "rent a car", "rental", "hasar tespit", "damage detection", "filo kiralama"] },
  { kod: "dugun-foto", ad: "Düğün & fotoğraf", renk: "#be185d", kelimeler: ["dugun", "wedding", "gelin", "culling", "nisan", "dugun fotograf", "wedding photo", "fotografci", "photographer"] },
  { kod: "3d-mekan", ad: "3D, AR & sanal tur", renk: "#059669", kelimeler: ["3d", "gaussian", "splat", "nerf", "ar", "vr", "sanal tur", "mimar", "emlak", "real estate", "interior", "mobilya", "ic mimari"] },
  { kod: "para-urun", ad: "Para kazanan ürünler", renk: "#16a34a", kelimeler: ["mrr", "arr", "gelir", "revenue", "saas", "startup", "abonelik", "per month", "aylik", "$/mo", "/month","paying customer", "paying users", "first customer", "first sale", "made $", "making $", "side project", "build in public", "buildinpublic", "indie hacker", "bootstrapped", "solopreneur", "ai agency", "kazandim", "kazaniyor", "kazanc", "musterim", "ilk musteri", "ayda", "para kazan", "para fikri"] },
  { kod: "diger", ad: "Diğer", renk: "#64748b", kelimeler: [] },
];

export const TEMA_KODLARI = TEMALAR.map((t) => t.kod);
export const temaBilgi = (kod?: string) => TEMALAR.find((t) => t.kod === kod) ?? TEMALAR[TEMALAR.length - 1];

/** Fikrin metninden en çok kelimesi geçen konuyu bulur (başlık 3 kat sayılır). */
export function temaBul(f: { baslik: string; ne_yapmislar?: string; bize_fikir?: string; etiketler?: string[]; sektor?: string }): string {
  const bas = norm(f.baslik);
  const govde = norm(`${f.ne_yapmislar ?? ""} ${(f.etiketler ?? []).join(" ")} ${f.sektor ?? ""}`);
  let en = "diger";
  let puan = 0;
  for (const t of TEMALAR) {
    let p = 0;
    for (const k of t.kelimeler) {
      if (kelimeVar(bas, k)) p += 3;
      else if (kelimeVar(govde, k)) p += 1;
    }
    if (p > puan) {
      puan = p;
      en = t.kod;
    }
  }
  return en;
}
