import {
  AI_MAX_CIKTI,
  AI_ZAMAN_ASIMI_MS,
  MODEL_HIZLI,
} from "@/lib/ai/modeller";
import { butceMusaitMi } from "@/lib/ai/butce";
import { maliyetHesapla, tahminiCagriMikro } from "@/lib/ai/maliyet";
import { anaPrisma } from "@/lib/prismaAna";
import { CLAUDE_ONEK, ClaudeHttpHatasi, claudeAnahtariVar, claudeIstek } from "@/lib/ai/claude";
import { NVIDIA_ONEK, NvidiaHatasi, nvidiaAnahtariVar, nvidiaIstek } from "@/lib/ai/nvidia";

const API_URL = "https://api.openai.com/v1/responses";
/** EVREN (SSB) OpenAI uyumlu uç. Model adı "evren:" ile başlarsa buraya gider. */
const EVREN_URL = "https://evren-llmapi.ssyz.org.tr/v1/responses";
const EVREN_ONEK = "evren:";

export class AiHatasi extends Error {
  readonly kod: string;
  constructor(mesaj: string, kod = "AI_HATA") {
    super(mesaj);
    this.name = "AiHatasi";
    this.kod = kod;
  }
}

/** Parti bölme / yeniden deneme yapmadan yukarı fırlatılacak hatalar. */
export function aiSertDurdurma(hata: unknown): boolean {
  return (
    hata instanceof AiHatasi &&
    (hata.kod === "TEST_TAVAN" ||
      hata.kod === "BUTCE_DOLDU" ||
      hata.kod === "KREDI_BITTI" ||
      hata.kod === "ANAHTAR_YOK" ||
      hata.kod === "ANAHTAR_GECERSIZ" ||
      hata.kod === "AI_KAPALI" ||
      hata.kod === "TEST_IZIN_YOK")
  );
}

/**
 * Sadece tek kullanımlık test izni tüketildikten sonra true.
 * Cron / bot / normal kuyruk bunu asla açamaz.
 */
let testBypass = false;

/**
 * Kill switch (env). Bypass ile yumuşatılmaz — UI ve cron hep gerçeği görür.
 * OpenAI kapısı istekAt içinde: aiKapaliMi() && !testBypass.
 */
export function aiKapaliMi(): boolean {
  const v = (process.env.AI_KAPALI || "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "evet" || v === "yes";
}

/**
 * Tek seferlik izin yoksa çalışmaz. İzin test başında tüketilir, bitince silinir.
 */
export async function aiTestBypassIle<T>(islem: () => Promise<T>): Promise<T> {
  const { testIzniniTuket, testIzniniSifirla } = await import("@/lib/ai/testIzin");
  const izin = await testIzniniTuket();
  if (!izin) {
    throw new AiHatasi(
      "Tek seferlik test izni yok. Ayarlar'dan «1 test izni ver» de, sonra testi başlat.",
      "TEST_IZIN_YOK"
    );
  }
  testBypass = true;
  try {
    return await islem();
  } finally {
    testBypass = false;
    await testIzniniSifirla();
  }
}

export function aiKullanilabilir(): boolean {
  // Varsayılan modeller Claude: OpenAI anahtarı şart değil
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY) && !aiKapaliMi();
}

export type AiGorsel = { url: string };

export type AiCabasi = "none" | "minimal" | "low" | "medium" | "high" | "xhigh";

/** Modelin kabul ettiği reasoning.effort değerine indirger. */
function reasoningEffort(model: string, caba?: AiCabasi): string {
  let effort: string = caba || "none";
  // gpt-5.4-nano/mini: minimal yok (none|low|medium|high|xhigh)
  if (
    effort === "minimal" &&
    /gpt-5\.4-(nano|mini)|-nano\b/i.test(model)
  ) {
    effort = "none";
  }
  return effort;
}

type OrtakSecenek = {
  sistem: string;
  metin: string;
  gorseller?: AiGorsel[];
  model?: string;
  caba?: AiCabasi;
  maxCikti?: number;
  zamanAsimiMs?: number;
  /** Logda hangi dosya/iş — zorunlu tutmaya çalış. */
  kaynak?: string;
  /** OpenAI'nin kendi web arama aracını açar. */
  webArama?: boolean;
};

type IcerikParcasi =
  | { type: "input_text"; text: string }
  | { type: "input_image"; image_url: string; detail: "auto" };

function girdiKur(secenek: OrtakSecenek) {
  const parcalar: IcerikParcasi[] = [{ type: "input_text", text: secenek.metin }];
  for (const g of secenek.gorseller ?? []) {
    parcalar.push({ type: "input_image", image_url: g.url, detail: "auto" });
  }
  return [
    { role: "system" as const, content: secenek.sistem },
    { role: "user" as const, content: parcalar },
  ];
}

type YanitParcasi = {
  type?: string;
  text?: string;
  refusal?: string;
};

type OpenAiYanit = {
  status?: string;
  output_text?: string;
  incomplete_details?: { reason?: string };
  output?: { type?: string; content?: YanitParcasi[] }[];
  error?: { message?: string };
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    output_tokens_details?: { reasoning_tokens?: number };
    input_tokens_details?: { cached_tokens?: number };
  };
};

/** Responses API: max_output_tokens yüzünden yarım kalan cevap. */
function yanitKesildiMi(yanit: OpenAiYanit): string | null {
  const sebep = yanit.incomplete_details?.reason;
  if (yanit.status === "incomplete" || sebep) {
    return sebep || "incomplete";
  }
  return null;
}

function metniAyikla(yanit: OpenAiYanit): string {
  if (typeof yanit.output_text === "string" && yanit.output_text.trim()) {
    return yanit.output_text;
  }
  for (const parca of yanit.output ?? []) {
    if (parca.type !== "message") continue;
    for (const icerik of parca.content ?? []) {
      if (icerik.type === "refusal" && icerik.refusal) {
        throw new AiHatasi(`Model isteği reddetti: ${icerik.refusal}`, "RED");
      }
      if (icerik.type === "output_text" && icerik.text) return icerik.text;
    }
  }
  if (yanit.incomplete_details?.reason) {
    throw new AiHatasi(
      `Yanıt tamamlanamadı (${yanit.incomplete_details.reason}).`,
      "EKSIK"
    );
  }
  throw new AiHatasi("Modelden metin yanıtı alınamadı.", "BOS_YANIT");
}

function timeoutMu(hata: unknown): boolean {
  if (!(hata instanceof Error)) return false;
  const ad = hata.name || "";
  const mesaj = hata.message || "";
  return (
    ad === "TimeoutError" ||
    ad === "AbortError" ||
    mesaj.includes("aborted") ||
    mesaj.includes("Timeout") ||
    mesaj.includes("timeout")
  );
}

async function cagriLogla(kayit: {
  kaynak: string;
  model: string;
  girdiToken: number;
  ciktiToken: number;
  reasoningToken: number;
  maliyetMikro: number;
  basarili: boolean;
  hata: string | null;
  sureMs: number;
  onbellekOkunan?: number;
  onbellekYazilan?: number;
}): Promise<void> {
  try {
    // Ortak API anahtarı harcaması (üye fiş okuma dahil) her zaman ana şemaya yazılır
    await anaPrisma.aiCagri.create({ data: kayit });
  } catch (e) {
    console.error("[ai-cagri-log]", e instanceof Error ? e.message : e);
  }
}

/** Claude yolu: ayrı cüzdan ve günlük tavan; geçici hatada en fazla 2 ek deneme. */
async function claudeIleIstekAt(govde: Record<string, unknown>, model: string, zamanAsimiMs: number, kaynak: string): Promise<OpenAiYanit> {
  if (!claudeAnahtariVar()) throw new AiHatasi("ANTHROPIC_API_KEY tanımlı değil.", "ANAHTAR_YOK");
  const { claudeBugunHarcamaMikro, claudeGunlukLimitUsd } = await import("@/lib/ai/butce");
  if ((await claudeBugunHarcamaMikro()) >= claudeGunlukLimitUsd() * 1_000_000) {
    throw new AiHatasi("Claude günlük tavanı doldu.", "BUTCE_DOLDU");
  }
  let sonHata: AiHatasi | null = null;
  for (let deneme = 0; deneme < 3; deneme++) {
    const bas = Date.now();
    try {
      const yanit = await claudeIstek(govde, zamanAsimiMs);
      const girdiToken = yanit.usage.input_tokens;
      const ciktiToken = yanit.usage.output_tokens;
      const maliyetMikro = maliyetHesapla({ model, girdiToken, ciktiToken });
      const kesilme = yanit.status === "incomplete" ? yanit.incomplete_details?.reason || "incomplete" : null;
      await cagriLogla({ kaynak, model, girdiToken, ciktiToken, reasoningToken: 0, maliyetMikro, basarili: !kesilme, hata: kesilme ? "KESILDI:" + kesilme : null, sureMs: Date.now() - bas, onbellekOkunan: yanit.usage.onbellek_okunan ?? 0, onbellekYazilan: yanit.usage.onbellek_yazilan ?? 0 });
      if (kesilme) throw new AiHatasi("Claude yanıtı kesildi (" + kesilme + ").", "KESILDI");
      return yanit;
    } catch (hata) {
      if (hata instanceof AiHatasi) throw hata;
      const sureMs = Date.now() - bas;
      const mesaj = hata instanceof Error ? hata.message.slice(0, 300) : "bilinmeyen";
      await cagriLogla({ kaynak, model, girdiToken: 0, ciktiToken: 0, reasoningToken: 0, maliyetMikro: 0, basarili: false, hata: mesaj, sureMs });
      if (hata instanceof ClaudeHttpHatasi) {
        if (hata.kod === "GECICI") {
          sonHata = new AiHatasi(hata.message, "GECICI");
          await new Promise((c) => setTimeout(c, 800 * (deneme + 1)));
          continue;
        }
        throw new AiHatasi(hata.message, hata.kod === "DIGER" ? "ISTEK_HATASI" : hata.kod);
      }
      if (timeoutMu(hata)) throw new AiHatasi("Claude zaman aşımı (" + zamanAsimiMs + "ms).", "TIMEOUT");
      throw new AiHatasi("Claude'a ulaşılamadı: " + mesaj, "AG_HATASI");
    }
  }
  throw sonHata ?? new AiHatasi("Claude geçici hatalardan sonra vazgeçildi.", "GECICI");
}

/** NVIDIA yolu (ücretsiz): 429 / 5xx'te bir ek deneme. */
async function nvidiaIleIstekAt(govde: Record<string, unknown>, model: string, zamanAsimiMs: number, kaynak: string): Promise<OpenAiYanit> {
  if (!nvidiaAnahtariVar()) throw new AiHatasi("NVIDIA_API_KEY tanımlı değil.", "ANAHTAR_YOK");
  let sonHata: AiHatasi | null = null;
  for (let deneme = 0; deneme < 2; deneme++) {
    const bas = Date.now();
    try {
      const yanit = await nvidiaIstek(govde, zamanAsimiMs);
      const kesilme = yanit.status === "incomplete" ? "max_output_tokens" : null;
      await cagriLogla({ kaynak, model, girdiToken: yanit.usage.input_tokens, ciktiToken: yanit.usage.output_tokens, reasoningToken: 0, maliyetMikro: 0, basarili: !kesilme, hata: kesilme ? "KESILDI:" + kesilme : null, sureMs: Date.now() - bas });
      if (kesilme) throw new AiHatasi("NVIDIA yanıtı kesildi.", "KESILDI");
      return yanit;
    } catch (hata) {
      if (hata instanceof AiHatasi) throw hata;
      const mesaj = hata instanceof Error ? hata.message.slice(0, 300) : "bilinmeyen";
      await cagriLogla({ kaynak, model, girdiToken: 0, ciktiToken: 0, reasoningToken: 0, maliyetMikro: 0, basarili: false, hata: mesaj, sureMs: Date.now() - bas });
      if (hata instanceof NvidiaHatasi && (hata.durum === 429 || hata.durum >= 500)) {
        sonHata = new AiHatasi(hata.message, "GECICI");
        await new Promise((c) => setTimeout(c, 1500));
        continue;
      }
      if (timeoutMu(hata)) throw new AiHatasi("NVIDIA zaman aşımı (" + zamanAsimiMs + "ms).", "TIMEOUT");
      throw new AiHatasi(mesaj, hata instanceof NvidiaHatasi ? "ISTEK_HATASI" : "AG_HATASI");
    }
  }
  throw sonHata ?? new AiHatasi("NVIDIA geçici hatalardan sonra vazgeçildi.", "GECICI");
}

/**
 * Tek HTTP denemesi. Timeout'ta retry YOK.
 * Sadece 429 ve 5xx için en fazla 2 ek deneme.
 */
async function istekAt(
  govde: Record<string, unknown>,
  zamanAsimiMs: number,
  kaynak: string
): Promise<OpenAiYanit> {
  // Sert kapı: env kapalıysa sadece tüketilmiş tek-sefer test bypass geçer.
  if (aiKapaliMi() && !testBypass) {
    throw new AiHatasi(
      "AI kapalı (AI_KAPALI=true). OpenAI çağrısı yok — test için tek seferlik izin gerekir.",
      "AI_KAPALI"
    );
  }

  const model = String(govde.model || MODEL_HIZLI);
  if (model.startsWith(CLAUDE_ONEK)) return claudeIleIstekAt(govde, model, zamanAsimiMs, kaynak);
  if (model.startsWith(NVIDIA_ONEK)) return nvidiaIleIstekAt(govde, model, zamanAsimiMs, kaynak);
  const evren = model.startsWith(EVREN_ONEK);
  const anahtar = evren ? process.env.EVREN_API_KEY : process.env.OPENAI_API_KEY;
  if (!anahtar) {
    throw new AiHatasi(
      evren
        ? "EVREN_API_KEY tanımlı değil."
        : "OPENAI_API_KEY tanımlı değil. Ayarlar > AI bölümündeki adımları izle.",
      "ANAHTAR_YOK"
    );
  }
  const istekGovdesi = evren ? { ...govde, model: model.slice(EVREN_ONEK.length) } : govde;
  const maxCikti = Number(govde.max_output_tokens) || AI_MAX_CIKTI;
  const tahminMikro = tahminiCagriMikro(model, maxCikti);

  // Günlük limit: çağrı başlamadan önce tahminle kontrol (sonra değil).
  if (!(await butceMusaitMi(tahminMikro))) {
    throw new AiHatasi(
      "Günlük AI bütçesi doldu — otomatik kesildi (çağrı öncesi tahmin).",
      "BUTCE_DOLDU"
    );
  }

  if (testBypass) {
    const { testTurButceMusaitMi } = await import("@/lib/ai/testIzin");
    if (!(await testTurButceMusaitMi(tahminMikro))) {
      throw new AiHatasi(
        "Test tavanı aşıldı — kalan mesajlar işlenmedi.",
        "TEST_TAVAN"
      );
    }
  }

  let sonGecici: AiHatasi | null = null;

  // deneme 0: asıl; 1-2: sadece 429/5xx
  for (let deneme = 0; deneme < 3; deneme++) {
    const bas = Date.now();
    try {
      const cevap = await fetch(evren ? EVREN_URL : API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${anahtar}`,
        },
        body: JSON.stringify(istekGovdesi),
        signal: AbortSignal.timeout(zamanAsimiMs),
        cache: "no-store",
      });

      const sureMs = Date.now() - bas;

      if (!cevap.ok) {
        const govdeMetni = await cevap.text().catch(() => "");
        // Kredi bitti: geçici değil, tekrar denemek deneme hakkını yakar
        if (cevap.status === 429 && /insufficient_quota|credit_balance_exhausted/.test(govdeMetni)) {
          throw new AiHatasi("OpenAI kredisi bitti — ilan çözümü durdu.", "KREDI_BITTI");
        }
        if (cevap.status === 429 || cevap.status >= 500) {
          sonGecici = new AiHatasi(
            `OpenAI geçici hata (${cevap.status}).`,
            "GECICI"
          );
          await cagriLogla({
            kaynak,
            model,
            girdiToken: 0,
            ciktiToken: 0,
            reasoningToken: 0,
            maliyetMikro: 0,
            basarili: false,
            hata: sonGecici.message,
            sureMs,
          });
          await new Promise((c) => setTimeout(c, 800 * (deneme + 1)));
          continue;
        }
        if (cevap.status === 401) {
          throw new AiHatasi("OpenAI anahtarı geçersiz.", "ANAHTAR_GECERSIZ");
        }
        throw new AiHatasi(
          `OpenAI isteği reddetti (${cevap.status}): ${govdeMetni.slice(0, 300)}`,
          "ISTEK_HATASI"
        );
      }

      const yanit = (await cevap.json()) as OpenAiYanit;
      const girdiToken = yanit.usage?.input_tokens ?? 0;
      const ciktiToken = yanit.usage?.output_tokens ?? 0;
      const reasoningToken =
        yanit.usage?.output_tokens_details?.reasoning_tokens ?? 0;
      const maliyetMikro = maliyetHesapla({
        model,
        girdiToken,
        ciktiToken,
        reasoningToken,
      });

      const kesilme = yanitKesildiMi(yanit);
      if (kesilme) {
        // Parayı ödedik ama JSON yarım — başarı sayma; parti bölünsün.
        await cagriLogla({
          kaynak,
          model,
          girdiToken,
          ciktiToken,
          reasoningToken,
          maliyetMikro,
          basarili: false,
          hata: `KESILDI:${kesilme}`,
          sureMs,
        });
        console.warn(
          `[ai] KESILDI kaynak=${kaynak} model=${model} out=${ciktiToken} reason=${kesilme}`
        );
        if (testBypass) {
          const { testTurHarcamaEkle } = await import("@/lib/ai/testIzin");
          await testTurHarcamaEkle(maliyetMikro);
        }
        await butceMusaitMi();
        throw new AiHatasi(
          `Yanıt max_output_tokens yüzünden kesildi (${kesilme}).`,
          "KESILDI"
        );
      }

      await cagriLogla({
        kaynak,
        model,
        girdiToken,
        ciktiToken,
        reasoningToken,
        maliyetMikro,
        basarili: true,
        hata: null,
        sureMs,
      });

      if (testBypass) {
        const { testTurHarcamaEkle } = await import("@/lib/ai/testIzin");
        await testTurHarcamaEkle(maliyetMikro);
      }

      // Çağrı sonrası gerçek harcama (Telegram kesmesi için).
      // Sonraki çağrı başlamadan önce tahminle tekrar kontrol edilir.
      await butceMusaitMi();

      return yanit;
    } catch (hata) {
      const sureMs = Date.now() - bas;

      // Timeout: retry YOK. OpenAI işi bitirmiş olabilir, yeniden denemek
      // aynı işi 3 kez faturalandırır.
      if (timeoutMu(hata)) {
        await cagriLogla({
          kaynak,
          model,
          girdiToken: 0,
          ciktiToken: 0,
          reasoningToken: 0,
          maliyetMikro: 0,
          basarili: false,
          hata: `Timeout ${zamanAsimiMs}ms (retry yok)`,
          sureMs,
        });
        throw new AiHatasi(
          `OpenAI zaman aşımı (${zamanAsimiMs}ms). Retry yok.`,
          "TIMEOUT"
        );
      }

      if (hata instanceof AiHatasi) {
        if (hata.kod === "GECICI") {
          sonGecici = hata;
          continue;
        }
        // Zaten loglanmış / bütçe hataları — ikinci kez yazma.
        if (
          hata.kod === "KESILDI" ||
          hata.kod === "TEST_TAVAN" ||
          hata.kod === "BUTCE_DOLDU"
        ) {
          throw hata;
        }
        await cagriLogla({
          kaynak,
          model,
          girdiToken: 0,
          ciktiToken: 0,
          reasoningToken: 0,
          maliyetMikro: 0,
          basarili: false,
          hata: hata.message.slice(0, 300),
          sureMs,
        });
        throw hata;
      }

      await cagriLogla({
        kaynak,
        model,
        girdiToken: 0,
        ciktiToken: 0,
        reasoningToken: 0,
        maliyetMikro: 0,
        basarili: false,
        hata: hata instanceof Error ? hata.message.slice(0, 300) : "ağ hatası",
        sureMs,
      });
      throw new AiHatasi(
        `OpenAI'ye ulaşılamadı: ${hata instanceof Error ? hata.message : "bilinmeyen"}`,
        "AG_HATASI"
      );
    }
  }

  if (sonGecici) throw sonGecici;
  throw new AiHatasi("OpenAI geçici hatalardan sonra vazgeçildi.", "GECICI");
}

function govdeKur(secenek: OrtakSecenek): Record<string, unknown> {
  const maxCikti = secenek.maxCikti ?? AI_MAX_CIKTI;
  const model = secenek.model || MODEL_HIZLI;
  const govde: Record<string, unknown> = {
    model,
    input: girdiKur(secenek),
    reasoning: { effort: reasoningEffort(model, secenek.caba) },
    max_output_tokens: maxCikti,
  };
  if (secenek.webArama) govde.tools = [{ type: "web_search" }];
  return govde;
}

/** Şemaya uyan JSON döndürür (Structured Outputs). */
export async function aiJson<T>(
  secenek: OrtakSecenek & { semaAdi: string; sema: Record<string, unknown> }
): Promise<T> {
  const govde = govdeKur(secenek);
  govde.text = {
    format: {
      type: "json_schema",
      name: secenek.semaAdi,
      strict: true,
      schema: secenek.sema,
    },
  };

  const yanit = await istekAt(
    govde,
    secenek.zamanAsimiMs || AI_ZAMAN_ASIMI_MS,
    secenek.kaynak || "aiJson"
  );
  const metin = metniAyikla(yanit);

  try {
    return JSON.parse(metin) as T;
  } catch {
    throw new AiHatasi("Model geçersiz JSON döndürdü.", "JSON_HATASI");
  }
}

/** Serbest metin döndürür (analiz raporu gibi). */
export async function aiMetin(secenek: OrtakSecenek): Promise<string> {
  const yanit = await istekAt(
    govdeKur(secenek),
    secenek.zamanAsimiMs || AI_ZAMAN_ASIMI_MS,
    secenek.kaynak || "aiMetin"
  );
  return metniAyikla(yanit).trim();
}

export type AiFonksiyonTanim = {
  type: "function";
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  strict?: boolean;
};

export type AiFonksiyonCagri = {
  callId: string;
  name: string;
  arguments: string;
};

type FonksiyonYanit = OpenAiYanit & {
  output?: {
    type?: string;
    id?: string;
    call_id?: string;
    name?: string;
    arguments?: string;
    content?: YanitParcasi[];
  }[];
};

function fonksiyonCagrilariniAyikla(yanit: FonksiyonYanit): AiFonksiyonCagri[] {
  const liste: AiFonksiyonCagri[] = [];
  for (const parca of yanit.output ?? []) {
    if (parca.type !== "function_call") continue;
    const callId = parca.call_id || parca.id;
    if (!callId || !parca.name) continue;
    liste.push({
      callId,
      name: parca.name,
      arguments: parca.arguments || "{}",
    });
  }
  return liste;
}

/**
 * Responses API + function calling döngüsü.
 * AI_KAPALI ise istekAt zaten fırlatır — çağıran önce kontrol etmeli.
 */
export async function aiAracli(secenek: {
  sistem: string;
  mesajlar: { rol: "user" | "assistant"; metin: string }[];
  araclar: AiFonksiyonTanim[];
  araciCalistir: (ad: string, argsJson: string) => Promise<unknown>;
  model?: string;
  caba?: AiCabasi;
  maxCikti?: number;
  zamanAsimiMs?: number;
  kaynak?: string;
  maxTur?: number;
}): Promise<string> {
  const maxTur = Math.min(Math.max(secenek.maxTur ?? 4, 1), 6);
  const input: unknown[] = [
    { role: "system", content: secenek.sistem },
    ...secenek.mesajlar.map((m) => ({
      role: m.rol === "assistant" ? "assistant" : "user",
      content: m.metin,
    })),
  ];

  const tools = secenek.araclar.map((a) => ({
    type: "function" as const,
    name: a.name,
    description: a.description,
    parameters: a.parameters,
    strict: a.strict !== false,
  }));

  for (let tur = 0; tur < maxTur; tur++) {
    const model = secenek.model || MODEL_HIZLI;
    const govde: Record<string, unknown> = {
      model,
      input,
      tools,
      reasoning: { effort: reasoningEffort(model, secenek.caba) },
      max_output_tokens: secenek.maxCikti ?? AI_MAX_CIKTI,
    };

    const yanit = (await istekAt(
      govde,
      secenek.zamanAsimiMs || AI_ZAMAN_ASIMI_MS,
      secenek.kaynak || "aiAracli"
    )) as FonksiyonYanit;

    const cagrilar = fonksiyonCagrilariniAyikla(yanit);
    if (cagrilar.length === 0) {
      return metniAyikla(yanit).trim();
    }

    for (const parca of yanit.output ?? []) {
      if (parca.type === "function_call") input.push(parca);
    }

    for (const c of cagrilar) {
      let cikti: unknown;
      try {
        cikti = await secenek.araciCalistir(c.name, c.arguments);
      } catch (e) {
        cikti = {
          hata: e instanceof Error ? e.message : "Araç hatası",
        };
      }
      input.push({
        type: "function_call_output",
        call_id: c.callId,
        output: JSON.stringify(cikti).slice(0, 12000),
      });
    }
  }

  throw new AiHatasi("Araç döngüsü üst sınırına ulaşıldı.", "ARAC_DONGU");
}

export async function aiDene<T>(
  islem: () => Promise<T>
): Promise<{ sonuc: T; hata: null } | { sonuc: null; hata: string }> {
  try {
    return { sonuc: await islem(), hata: null };
  } catch (hata) {
    const mesaj =
      hata instanceof Error ? hata.message : "Bilinmeyen AI hatası";
    console.error("[ai]", mesaj);
    return { sonuc: null, hata: mesaj };
  }
}
