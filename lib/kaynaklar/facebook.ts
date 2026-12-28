/**
 * Facebook grupları (görünmez tarayıcı + yedek hesabın oturumu).
 *
 * Kurulum (sunucu, uygulama klasörü DIŞINDA — Next derlemesine girmesin):
 *   mkdir /home/yukavci/fbtest && cd /home/yukavci/fbtest && npm i playwright@1.49.1
 *   PLAYWRIGHT_BROWSERS_PATH=/home/yukavci/fbtest/tarayici npx playwright install --with-deps chromium
 * Oturum: kullanıcı kendi tarayıcısında giriş yapar, Cookie-Editor ile JSON dışa aktarır;
 *   scripts/facebook-oturum.ts ile FB_OTURUM dosyasına yazılır (robot doğrulamasını insan geçer).
 *
 * Okunan gönderiler WhatsApp ile aynı kuyruğa (mesajlariKuyrugaAl) girer: yem/spam süzgeci,
 * bölge, araç, tekrar ve AI aynen uygulanır.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { illeriBul } from "@/lib/iller";
import { FB_EN_ESKI_MS, fbHikayeleriTopla, fbKartZamani, type FbHikaye } from "@/lib/kaynaklar/fbZaman";
import { KAYDIRMA_EN_FAZLA, KAYDIRMA_OLAGAN, fbDevamKaydirilsinMi } from "@/lib/kaynaklar/fbRotasyon";
import { FOTO_MAX_BAYT, fotoMetni, fotoOkunabilir } from "@/lib/kaynaklar/fotoOku";
import { cepTelefonlariCikar, rotaSatirSayisi } from "@/lib/kaynaklar/onFiltre";

export const FACEBOOK_GRUP = "FACEBOOK_GRUP";
export const FACEBOOK_ORTAK_HEDEF = "feed:ortak";
export const FB_DIZIN = process.env.FB_TARAYICI_DIR || "/home/yukavci/fbtest";
export const FB_OTURUM = process.env.FB_OTURUM || `${FB_DIZIN}/oturum.json`;
const GORULEN_DOSYA = `${FB_DIZIN}/gorulen.json`;
const OCR_ONBELLEK_DOSYA = `${FB_DIZIN}/ocr-onbellek.json`;
const KILIT_DOSYA = `${FB_DIZIN}/facebook.lock`;
/**
 * Kilit sahibi süreç YAŞIYORSA kilit çalınmaz (tur 9-12 dk sürüyor; eski 8 dk sınırı panel testinin
 * aynı hesapla ikinci Chromium açmasına yol açıyordu). Yalnız askıda kalmış süreç için acil üst sınır.
 */
const KILIT_UST_SINIR_MS = 2 * 60 * 60 * 1000;

/** Var olan kilit silinip yeniden alınabilir mi? Ölü süreç → evet; yaşayan süreç → yalnız 2 saati aştıysa. */
export function fbKilitCalinabilirMi(surecYasiyor: boolean, baslangicMs: number | undefined, simdiMs: number): boolean {
  if (!surecYasiyor) return true;
  if (!baslangicMs) return false;
  return simdiMs - baslangicMs > KILIT_UST_SINIR_MS;
}

export type PlaywrightCerez = {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: "Strict" | "Lax" | "None";
};

export type FbDurum = {
  kapali: boolean;
  tarayiciKurulu: boolean;
  oturumKayitli: boolean;
  oturumTarihi: Date | null;
};

/** Kullanıcının şahsi/reklam ana hesabı: yanlışlıkla yapıştırılsa bile sunucu ASLA kullanmaz, otomatik siler. */
const KORUNAN_ANA_HESAP_IDLER = new Set(["100003068602627"]);

function atomikYaz(hedefYol: string, icerik: string, mode?: number): void {
  fs.mkdirSync(path.dirname(hedefYol), { recursive: true });
  const gecici = `${hedefYol}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(gecici, icerik, mode ? { encoding: "utf8", mode } : { encoding: "utf8" });
  fs.renameSync(gecici, hedefYol);
}

function cerezListesiGecerliMi(
  liste: { name?: string; value?: string }[]
): { gecerli: boolean; korunan: boolean; cUser: string } {
  const cUsers = liste.filter((c) => c.name === "c_user" && c.value).map((c) => String(c.value));
  const xsVar = liste.some((c) => c.name === "xs" && Boolean(c.value));
  const ekProfilVar = liste.some((c) => c.name === "i_user" && Boolean(c.value));
  const anaHesapVar = cUsers.some((id) => KORUNAN_ANA_HESAP_IDLER.has(id));
  if (anaHesapVar || ekProfilVar) {
    return { gecerli: false, korunan: true, cUser: cUsers[0] || "" };
  }
  return { gecerli: cUsers.length > 0 && xsVar, korunan: false, cUser: cUsers[0] || "" };
}

function disktekiOturumuOku(): { gecerli: boolean; cUser: string; mtime: Date | null } {
  try {
    if (!fs.existsSync(FB_OTURUM)) return { gecerli: false, cUser: "", mtime: null };
    const st = fs.statSync(FB_OTURUM);
    const icerik = fs.readFileSync(FB_OTURUM, "utf8");
    const parsed = JSON.parse(icerik) as { cookies?: { name?: string; value?: string }[] };
    const liste = Array.isArray(parsed?.cookies) ? parsed.cookies : [];
    const kontrol = cerezListesiGecerliMi(liste);
    if (kontrol.korunan) {
      fs.unlinkSync(FB_OTURUM);
      return { gecerli: false, cUser: "", mtime: null };
    }
    return { gecerli: kontrol.gecerli, cUser: kontrol.cUser, mtime: st.mtime };
  } catch {
    return { gecerli: false, cUser: "", mtime: null };
  }
}

/**
 * Diskteki oturum dosyasında ana şahsi hesap veya ana hesaba bağlı "Ek Profil" (i_user)
 * varsa dosyayı anında siler (şahsi hesap ban yemesin).
 */
export function korunanHesapVarsaTemizle(): boolean {
  try {
    if (!fs.existsSync(FB_OTURUM)) return false;
    const icerik = fs.readFileSync(FB_OTURUM, "utf8");
    const parsed = JSON.parse(icerik) as { cookies?: { name?: string; value?: string }[] };
    const liste = Array.isArray(parsed?.cookies) ? parsed.cookies : [];
    if (cerezListesiGecerliMi(liste).korunan) {
      fs.unlinkSync(FB_OTURUM);
      return true;
    }
  } catch {
    /* bozuk dosya okunamazsa geç */
  }
  return false;
}

export function fbOturumSil(): void {
  try {
    if (fs.existsSync(FB_OTURUM)) fs.unlinkSync(FB_OTURUM);
  } catch {
    /* yok say */
  }
}

export function fbDurumOku(): FbDurum {
  const kapali = process.env.FB_ZORLA_KAPALI === "1";
  const tarayiciKurulu = fs.existsSync(`${FB_DIZIN}/node_modules/playwright`);
  const disk = disktekiOturumuOku();
  return {
    kapali,
    tarayiciKurulu,
    oturumKayitli: disk.gecerli,
    oturumTarihi: disk.gecerli ? disk.mtime : null,
  };
}

/**
 * Aynı anda iki Chromium'un (cron-facebook + canlı test) aynı yedek Facebook hesabına
 * girip güvenlik uyarısı tetiklemesini önleyen süreçler arası kilit.
 */
export function fbKilitAl(kaynak: string): (() => void) | null {
  try {
    fs.mkdirSync(path.dirname(KILIT_DOSYA), { recursive: true });
  } catch {
    /* klasör oluşturulamazsa aşağıda yakalanır */
  }

  for (let deneme = 0; deneme < 2; deneme++) {
    try {
      const fd = fs.openSync(KILIT_DOSYA, "wx", 0o600);
      fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, baslangicMs: Date.now(), kaynak }), "utf8");
      fs.closeSync(fd);
      return () => {
        try {
          const mevcut = JSON.parse(fs.readFileSync(KILIT_DOSYA, "utf8")) as { pid?: number };
          if (mevcut?.pid === process.pid) fs.unlinkSync(KILIT_DOSYA);
        } catch {
          /* kilit zaten kalkmış */
        }
      };
    } catch (e) {
      const kod = (e as NodeJS.ErrnoException)?.code;
      if (kod !== "EEXIST" || deneme > 0) return null;
      try {
        const mevcut = JSON.parse(fs.readFileSync(KILIT_DOSYA, "utf8")) as {
          pid?: number;
          baslangicMs?: number;
        };
        let surecYasiyor = false;
        if (mevcut?.pid && mevcut.pid > 0) {
          try {
            process.kill(mevcut.pid, 0);
            surecYasiyor = true;
          } catch (killErr) {
            surecYasiyor = (killErr as NodeJS.ErrnoException)?.code === "EPERM";
          }
        }
        if (fbKilitCalinabilirMi(surecYasiyor, mevcut?.baslangicMs, Date.now())) {
          fs.unlinkSync(KILIT_DOSYA);
          continue;
        }
      } catch {
        try {
          fs.unlinkSync(KILIT_DOSYA);
          continue;
        } catch {
          return null;
        }
      }
      return null;
    }
  }
  return null;
}

function sameSiteCevir(ham: unknown): "Strict" | "Lax" | "None" {
  const s = String(ham || "").trim().toLowerCase();
  if (s === "none" || s === "no_restriction") return "None";
  if (s === "strict") return "Strict";
  return "Lax";
}

/**
 * Cookie-Editor JSON dizisini, Playwright storageState JSON'unu veya
 * "c_user=...; xs=..." düz çerez metnini Playwright oturum biçimine çevirir.
 */
export function cookieEditoruPlaywrightaCevir(hamMetin: string): {
  storageState: { cookies: PlaywrightCerez[]; origins: never[] };
  cerezSayisi: number;
  kullaniciId: string;
} {
  const metin = (hamMetin || "").trim();
  if (!metin) {
    throw new Error("Çerez metni boş. Cookie-Editor eklentisinden Export → JSON yapıp yapıştır.");
  }

  let hamListe: Record<string, unknown>[] = [];
  if (metin.startsWith("[") || metin.startsWith("{")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(metin);
    } catch {
      throw new Error("Yapıştırılan JSON bozuk. Cookie-Editor → Export → JSON ile tekrar kopyala.");
    }
    if (Array.isArray(parsed)) {
      hamListe = parsed.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"));
    } else if (
      parsed &&
      typeof parsed === "object" &&
      Array.isArray((parsed as { cookies?: unknown }).cookies)
    ) {
      hamListe = ((parsed as { cookies: unknown[] }).cookies).filter(
        (x): x is Record<string, unknown> => Boolean(x && typeof x === "object")
      );
    } else {
      throw new Error("JSON içinde çerez listesi bulunamadı.");
    }
  } else if (/^#\s*(Netscape )?HTTP Cookie File/im.test(metin) || metin.split("\n").some((s) => s.split("\t").length >= 7)) {
    // Netscape cookies.txt (Get cookies.txt eklentisi): domain \t altAlan \t path \t secure \t bitiş \t ad \t değer
    for (const satir of metin.split(/\r?\n/)) {
      const s = satir.replace(/^#HttpOnly_/, "");
      if (!s || s.startsWith("#")) continue;
      const p = s.split("\t");
      if (p.length < 7) continue;
      const bitis = Number(p[4]);
      hamListe.push({
        domain: p[0],
        path: p[2] || "/",
        secure: p[3].toUpperCase() === "TRUE",
        expirationDate: bitis > 0 ? bitis : undefined,
        name: p[5],
        value: p.slice(6).join("\t"),
        httpOnly: satir.startsWith("#HttpOnly_"),
        sameSite: "no_restriction",
      });
    }
  } else {
    // Düz "c_user=123; xs=abc" satırı
    for (const parca of metin.split(";")) {
      const esit = parca.indexOf("=");
      if (esit <= 0) continue;
      const name = parca.slice(0, esit).trim();
      const value = parca.slice(esit + 1).trim();
      if (name && value) {
        hamListe.push({ name, value, domain: ".facebook.com", path: "/", secure: true, sameSite: "None" });
      }
    }
  }

  const cookies: PlaywrightCerez[] = [];
  for (const c of hamListe) {
    const name = String(c.name || "").trim();
    const value = String(c.value ?? "").trim();
    if (!name || !value) continue;
    const domainHam = String(c.domain || ".facebook.com").trim().toLowerCase();
    const sadeDomain = domainHam.replace(/^\./, "");
    if (!/^(?:[a-z0-9-]+\.)*facebook\.com$/i.test(sadeDomain)) continue;
    const sameSite = sameSiteCevir(c.sameSite);
    const hamExp = Number(c.expirationDate ?? c.expires ?? -1);
    const expires = Number.isFinite(hamExp) && hamExp > 0 ? Math.floor(hamExp) : -1;
    cookies.push({
      name,
      value,
      // "facebook.com" noktasız bırakılırsa Playwright hostOnly sayar ve www.facebook.com'a göndermez
      domain: domainHam.startsWith(".") ? domainHam : `.${sadeDomain}`,
      path: String(c.path || "/"),
      expires,
      httpOnly: Boolean(c.httpOnly),
      // Chromium kuralı: SameSite=None ise secure zorunlu
      secure: sameSite === "None" ? true : c.secure !== false,
      sameSite,
    });
  }

  const kontrol = cerezListesiGecerliMi(cookies);
  if (kontrol.korunan) {
    throw new Error(
      "Güvenlik kilidi: Bu çerez senin hakiki ana hesabına (veya ana hesabının içinden açılmış Ek Profil'e) ait! Ana hesabının zarar görmemesi için kaydedilmedi. Lütfen Gizli Sekme (Ctrl+Shift+N) açıp tamamen ayrı bir e-postayla sıfırdan bağımsız bir Facebook hesabı oluşturup onun çerezini yapıştır."
    );
  }
  if (!kontrol.gecerli) {
    throw new Error(
      "Facebook giriş çerezleri (c_user ve xs) bulunamadı. Önce tarayıcıda yedek Facebook hesabına giriş yap, sonra Cookie-Editor'den kopyala."
    );
  }

  return {
    storageState: { cookies, origins: [] },
    cerezSayisi: cookies.length,
    kullaniciId: kontrol.cUser,
  };
}

/** Doğrulanmış Facebook çerezlerini sunucudaki oturum dosyasına atomik yazar. */
export function fbOturumKaydet(hamMetin: string): { cerezSayisi: number; kullaniciId: string } {
  const { storageState, cerezSayisi, kullaniciId } = cookieEditoruPlaywrightaCevir(hamMetin);
  atomikYaz(FB_OTURUM, JSON.stringify(storageState, null, 2), 0o600);
  return { cerezSayisi, kullaniciId };
}

export type FbGrup = { id: string; ad: string };
/**
 * Facebook başlığa göreli sürenin yanına tam tarih de koyuyor ("9 dakika önce 1 Aralık 2026 Salı, 09:21 9d").
 * "1 Aralık" kısmı eski tarih sanılıp BÜTÜN gönderiler bayat sayılıyordu: tam tarih (yıl + saat içeren) atılır.
 */
function tamTarihleriAt(metin: string): string {
  return metin.replace(
    /\d{1,2}\s+(?:Ocak|Şubat|Mart|Nisan|Mayıs|Haziran|Temmuz|Ağustos|Eylül|Ekim|Kasım|Aralık|January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4}[^·•\d]{0,24}\d{1,2}[:.]\d{2}/gu,
    " "
  );
}

export type FbGonderi = { metin: string; anahtar: string; tazeMi?: boolean; bayatMi?: boolean; /** Gerçek paylaşım anı (ms); okunamadıysa null */ zamanMs?: number | null };
export type FbOrtakGonderi = FbGonderi & {
  grupId: string | null;
  grupAdi: string | null;
};

/**
 * Gönderi başlığında açıkça bayat/sabitlenmiş ifade (Dün, 3g, 2h=hafta, Sabitlendi, ay adı vb.) var mı?
 */
export function fbGonderiBayatMi(kartBasi: string): boolean {
  const s = tamTarihleriAt((kartBasi || "").replace(/\u00A0/g, " ")).slice(0, 240);
  if (!s) return false;
  if (
    /(?:^|[\s·•])(?:[Dd][üu]n|[Yy]esterday|[Ss]abitlendi|[Pp]inned|\d{1,2}\s+(?:Oca|Şub|Mar|Nis|May|Haz|Tem|Ağu|Eyl|Eki|Kas|Ara|Ocak|Şubat|Mart|Nisan|Mayıs|Haziran|Temmuz|Ağustos|Eylül|Ekim|Kasım|Aralık|Jan|Feb|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec))(?=$|[\s·•.,])/u.test(
      s
    )
  ) {
    return true;
  }
  const ingilizceMi = /\b(?:Just\s*now|hrs?|mins?|secs?|weeks?|days?|Shared\s+with|Public|Private)\b/.test(s);
  if (ingilizceMi) {
    return /(?:^|[\s·•])(?:(?:[5-9]|1\d|2[0-4])\s*(?:h|hrs?|hours?)|\d+\s*(?:d|days?|w|wks?|weeks?|mo|y|yrs?))(?=$|[\s·•.,])/u.test(
      s
    );
  }
  // Türkçe (tr-TR): d=dakika, s=saat, g=gün, h=hafta (tek harfliler küçük harfe duyarlı; "3D Lojistik" vurulmaz)
  return /(?:^|[\s·•])(?:(?:[5-9]|1\d|2[0-4])\s*(?:s|[Ss]aat|[Ss]a\.?)|\d+\s*(?:g|[Gg][üu]n|h|[Hh]f\.?|[Hh]afta|[Aa]y|y|[Yy][ıi]l))(?=$|[\s·•.,])/u.test(
    s
  );
}

/**
 * Gönderi kartının üst başlığındaki süre bilgisinden son ~4 saat içinde atılıp atılmadığını anlar.
 * Türkçe Facebook'taki "5d" / "15 d" (dakika) ve "1s" / "2s" (saat) ile İngilizce birimleri karıştırmaz.
 */
export function fbGonderiTazeMi(kartBasi: string): boolean {
  const s = tamTarihleriAt((kartBasi || "").replace(/\u00A0/g, " ")).slice(0, 240);
  if (!s || fbGonderiBayatMi(s)) return false;
  const ingilizceMi = /\b(?:Just\s*now|hrs?|mins?|secs?|weeks?|days?|Shared\s+with|Public|Private)\b/.test(s);
  if (ingilizceMi) {
    return /(?:^|[\s·•])(?:[Jj]ust\s*now|\d{1,2}\s*(?:s|secs?|m|mins?|minutes?)|[1-4]\s*(?:h|hrs?|hours?))(?=$|[\s·•.,])/u.test(
      s
    );
  }
  return /(?:^|[\s·•])(?:[Aa]z\s*[öo]nce|[Şş]imdi|\d{1,2}\s*(?:sn\.?|saniye|d|[Dd]k\.?|[Dd]akika)|[1-4]\s*(?:s|[Ss]aat|[Ss]a\.?))(?=$|[\s·•.,])/u.test(
    s
  );
}

export class FbOturumHatasi extends Error {}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Playwright uygulama bağımlılığı değil (tipleri de yok): ayrı klasörden yüklenir. */
type Sayfa = any;
async function playwright(): Promise<any> {
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH && fs.existsSync(`${FB_DIZIN}/tarayici`)) process.env.PLAYWRIGHT_BROWSERS_PATH = `${FB_DIZIN}/tarayici`;
  const yol = `${FB_DIZIN}/node_modules/playwright/index.mjs`;
  return import(/* webpackIgnore: true */ yol);
}

export function fbHazirMi(): boolean {
  const disk = disktekiOturumuOku();
  // Ayarlar'dan oturum kaydedilmişse eski .env FB_KAPALI=1 kalıntısı engellemesin;
  // durdurmak için Ayarlar'daki "Oturumu Kaldır / Durdur" kullanılır.
  return (
    process.env.FB_ZORLA_KAPALI !== "1" &&
    disk.gecerli &&
    fs.existsSync(`${FB_DIZIN}/node_modules/playwright`)
  );
}

const bekle = (ms: number) => new Promise((c) => setTimeout(c, ms));
const rastgele = (a: number, b: number) => a + Math.floor(Math.random() * (b - a));

/** Gönderi anahtarı: metnin sade hali (aynı gönderi tekrar okununca kuyruğa girmesin). */
export function gonderiAnahtari(metin: string): string {
  return createHash("sha1").update(metin.toLocaleLowerCase("tr").replace(/\s+/g, " ").slice(0, 300)).digest("hex").slice(0, 20);
}

/**
 * Görülen gönderi 24 saat tutulur (13.12: kart yaşı okunamadığı için 6 saatte unutulan sabitlenmiş /
 * eski gönderiler her 6 saatte yeniden AI'ya gidip bayat ilan oluyordu).
 * Aynı metni yeniden paylaşan kişinin ilanı kaçmasın diye: kart yaşı "taze" okunursa (son ~4 saat)
 * ve önceki görülme 6 saatten eskiyse gönderi YENİ sayılır (fbGorulmusMu).
 * Dosyada "anahtar|zamanMs" tutulur; zamansız eski kayıtlar ilk okumada şimdiden başlar.
 */
const GORULEN_SURE_MS = 24 * 3600e3;
const GORULEN_TAZE_YENIDEN_MS = 6 * 3600e3;
const gorulenZaman = new Map<string, number>();

/**
 * Daha önce görülmüş anahtar yine de "görüldü" sayılsın mı?
 * Taze (son ~4 saat) okunan kart 6 saatten önce görülmüşse aynı metinle atılmış yeni gönderidir → hayır.
 */
export function gorulmeGecerliMi(gorulmeMs: number | undefined, tazeMi: boolean | undefined, simdiMs: number, zamanMs?: number | null): boolean {
  // Gerçek saat biliniyorsa kesin: son görüldüğünden sonra paylaşılmışsa yeni gönderidir
  if (zamanMs != null && gorulmeMs !== undefined) return zamanMs <= gorulmeMs;
  if (!tazeMi || gorulmeMs === undefined) return true;
  return simdiMs - gorulmeMs <= GORULEN_TAZE_YENIDEN_MS;
}

/** Gönderi bu grupta görülmüş mü? (gorulenOku sonrası; taze yeniden paylaşımı yeni sayar) */
export function fbGorulmusMu(onceki: Set<string>, anahtar: string, tazeMi?: boolean, zamanMs?: number | null): boolean {
  if (!onceki.has(anahtar)) return false;
  if (gorulmeGecerliMi(gorulenZaman.get(anahtar), tazeMi, Date.now(), zamanMs)) return true;
  // Yeniden işlenecek: görülme zamanını şimdiye çek ki sonraki okumalarda tekrar yeni sayılmasın
  gorulenZaman.set(anahtar, Date.now());
  return false;
}

/** Turdaki kartların %90'ından fazlasının yaşı okunamıyorsa (en az 30 kart) yaş okuma bozuk sayılır. */
export function fbYasOkumaBozukMu(toplamKart: number, belirsizKart: number): boolean {
  return toplamKart >= 30 && belirsizKart / toplamKart > 0.9;
}

/** Grup → görülen gönderi anahtarları (son 400, son 24 saat). */
export function gorulenOku(): Record<string, string[]> {
  let ham: Record<string, string[]> = {};
  try {
    ham = JSON.parse(fs.readFileSync(GORULEN_DOSYA, "utf8")) as Record<string, string[]>;
  } catch {
    return {};
  }
  const simdi = Date.now();
  const sonuc: Record<string, string[]> = {};
  for (const [grup, liste] of Object.entries(ham)) {
    const tut: string[] = [];
    for (const kayit of liste) {
      const [anahtar, z] = kayit.split("|");
      const zaman = Number(z) || simdi;
      if (simdi - zaman > GORULEN_SURE_MS) continue;
      if (!gorulenZaman.has(anahtar)) gorulenZaman.set(anahtar, zaman);
      tut.push(anahtar);
    }
    sonuc[grup] = tut;
  }
  return sonuc;
}
export function gorulenYaz(g: Record<string, string[]>): void {
  const simdi = Date.now();
  const yaz: Record<string, string[]> = {};
  for (const k of Object.keys(g)) {
    // Yeniden işlenen anahtar listede iki kez geçebilir: son geçtiği yeri tut
    const tekil = [...new Set([...g[k]].reverse())].reverse();
    yaz[k] = tekil.slice(-400).map((a) => {
      if (!gorulenZaman.has(a)) gorulenZaman.set(a, simdi);
      return `${a}|${gorulenZaman.get(a)}`;
    });
  }
  atomikYaz(GORULEN_DOSYA, JSON.stringify(yaz));
}

export async function fbOturumAc(): Promise<{ sayfa: Sayfa; kapat: () => Promise<void> }> {
  const baslangicOturum = disktekiOturumuOku();
  if (!baslangicOturum.gecerli) {
    throw new FbOturumHatasi("Geçerli Facebook oturumu bulunamadı.");
  }
  const { chromium } = await playwright();
  const tarayici = await chromium.launch({
    headless: true,
    args: ["--disable-blink-features=AutomationControlled", "--no-sandbox"],
  });
  try {
    const surum = String(tarayici.version?.() || "131.0.6778.85");
    const anaSurum = surum.split(".")[0] || "131";
    const linuxMu = process.platform === "linux";
    // Windows UA + Linux çekirdeği çakışması ve HeadlessChrome başlığı checkpoint tetikler;
    // sunucunun gerçek işletim sistemi ve tarayıcı sürümüyle birebir tutarlı kimlik kullan.
    const isletim = linuxMu ? "X11; Linux x86_64" : "Windows NT 10.0; Win64; x64";
    const platformAd = linuxMu ? "Linux" : "Windows";
    const ua = `Mozilla/5.0 (${isletim}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${surum} Safari/537.36`;

    const bag = await tarayici.newContext({
      storageState: FB_OTURUM,
      locale: "tr-TR",
      timezoneId: "Europe/Istanbul",
      userAgent: ua,
      viewport: { width: 1366, height: 900 },
      extraHTTPHeaders: {
        "Accept-Language": "tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7",
        "Sec-CH-UA": `"Google Chrome";v="${anaSurum}", "Chromium";v="${anaSurum}", "Not_A Brand";v="24"`,
        "Sec-CH-UA-Mobile": "?0",
        "Sec-CH-UA-Platform": `"${platformAd}"`,
      },
    });
    await bag.addInitScript(
      ({ p, v }: { p: string; v: string }) => {
        Object.defineProperty(navigator, "webdriver", { get: () => false });
        const uad = (navigator as any).userAgentData;
        if (uad) {
          Object.defineProperty(navigator, "userAgentData", {
            get: () => ({
              brands: [
                { brand: "Google Chrome", version: v },
                { brand: "Chromium", version: v },
                { brand: "Not_A Brand", version: "24" },
              ],
              mobile: false,
              platform: p,
            }),
          });
        }
      },
      { p: platformAd, v: anaSurum }
    );
    const sayfa = await bag.newPage();
    sayfa.__oturumBozuldu = false;
    const kapat = async () => {
      try {
        // Yalnız oturum düşmediyse, kullanıcı bu sırada oturumu silmediyse / başka hesaba geçmediyse
        // ve tarayıcıda hâlâ geçerli c_user + xs çerezleri varsa taze çerezi atomik yaz.
        if (!sayfa.__oturumBozuldu && fs.existsSync(FB_OTURUM)) {
          const guncelDisk = disktekiOturumuOku();
          if (guncelDisk.gecerli && guncelDisk.cUser === baslangicOturum.cUser) {
            const state = await bag.storageState().catch(() => null);
            if (state && Array.isArray(state.cookies)) {
              const kontrol = cerezListesiGecerliMi(state.cookies);
              if (kontrol.gecerli && !kontrol.korunan) {
                atomikYaz(FB_OTURUM, JSON.stringify(state, null, 2), 0o600);
              }
            }
          }
        }
      } catch {
        /* kapanış hatası yutulur */
      } finally {
        await tarayici.close().catch(() => null);
      }
    };
    return { sayfa, kapat };
  } catch (e) {
    await tarayici.close().catch(() => null);
    throw e;
  }
}

function oturumKontrol(sayfa: Sayfa): void {
  const url = sayfa.url();
  if (/\/login|checkpoint|two_step_verification|\/recover/.test(url)) {
    sayfa.__oturumBozuldu = true;
    throw new FbOturumHatasi(`Facebook giriş / doğrulama istiyor (${url.split("?")[0]})`);
  }
}

const KATILINAN_MAKS_KAYDIRMA = 40;
const ARDISIK_BOS_SINIR = 3;

/** Hesabın katıldığı gruplar (500+ gruba kadar ölçeklenir, liste bitince erken durur). */
export async function katilinanGruplar(sayfa: Sayfa): Promise<FbGrup[]> {
  await sayfa.goto("https://www.facebook.com/groups/joins/?nav_source=tab", { waitUntil: "domcontentloaded", timeout: 60000 });
  await bekle(6000);
  oturumKontrol(sayfa);
  // Sol sabit menüye takılmamak için fareyi orta ana sütuna konumlandır
  await sayfa.mouse.move(680, 450).catch(() => null);

  const gruplar = new Map<string, string>();
  let ardisikYeniYok = 0;

  for (let i = 0; i < KATILINAN_MAKS_KAYDIRMA; i++) {
    const oncekiBoyut = gruplar.size;
    const parca: { href: string; ad: string }[] = await sayfa.$$eval("a[href*='/groups/']", (as: any[]) =>
      as.map((a: any) => ({
        href: String(a.href || "").split("?")[0].split("#")[0],
        ad: String(a.textContent || "").trim(),
      }))
    );
    for (const p of parca) {
      const m = p.href.match(/facebook\.com\/groups\/([^/?#]+)\/?$/);
      if (!m || ["feed", "discover", "joins", "create", "search", "notifications", "settings", "categories"].includes(m[1].toLowerCase())) {
        continue;
      }
      if (!p.ad || /^(Grubu gör|Gruba git|Gruba katıl|Katıl|Katıldın|Ziyaret Et|Join|Joined|View group)$/i.test(p.ad)) {
        continue;
      }
      const ad = p.ad
        .replace(/En son .*?aktifti$/i, "")
        .replace(/Last active .*?ago$/i, "")
        .replace(/Okunmamış .*$/i, "")
        .trim();
      if (ad.length >= 4 && !gruplar.has(m[1])) gruplar.set(m[1], ad);
    }

    if (gruplar.size === oncekiBoyut) {
      ardisikYeniYok += 1;
      if (ardisikYeniYok >= ARDISIK_BOS_SINIR) break;
      if (ardisikYeniYok === 2) await bekle(1500);
    } else {
      ardisikYeniYok = 0;
    }

    const kaydirmaPx = rastgele(2600, 3400);
    await sayfa.mouse.wheel(0, kaydirmaPx);
    await sayfa.evaluate((dy: number) => window.scrollBy(0, dy), kaydirmaPx).catch(() => null);
    await bekle(rastgele(1500, 2400));
  }
  return [...gruplar].map(([id, ad]) => ({ id, ad }));
}

/**
 * Facebook yönlendirme linkini (l.facebook.com/l.php?u=...) gerçek WhatsApp / Telegram
 * grup veya kanal davet adresine çözer. Paylaşım kartlarındaki gizli grup linklerini yakalar.
 */
export function fbDisBaglantiCoz(href: string): string | null {
  if (!href) return null;
  let hedef = href.trim();
  try {
    const u = new URL(hedef);
    if (
      /^(?:[a-z0-9-]+\.)*facebook\.com$/i.test(u.hostname) &&
      (u.pathname === "/l.php" || u.pathname.startsWith("/flx/warn"))
    ) {
      const asil = u.searchParams.get("u");
      if (asil) hedef = asil.trim();
    }
  } catch {
    /* geçersiz URL ise ham metne bak */
  }
  const m = hedef.match(
    /https?:\/\/(?:www\.)?(?:chat\.whatsapp\.com\/(?:invite\/)?[A-Za-z0-9_-]{16,}|(?:whatsapp\.com|wa\.me)\/channel\/[A-Za-z0-9_-]{16,}|(?:t\.me|telegram\.me|telegram\.dog)\/(?:joinchat\/|\+)?[A-Za-z0-9_-]{4,})/i
  );
  return m ? m[0] : null;
}

let fbOcrDiskYuklendi = false;
const fbOkunanGorseller = new Map<string, string>();

function fbOcrOnbellekYukle(): void {
  if (fbOcrDiskYuklendi) return;
  fbOcrDiskYuklendi = true;
  try {
    if (!fs.existsSync(OCR_ONBELLEK_DOSYA)) return;
    const ham = JSON.parse(fs.readFileSync(OCR_ONBELLEK_DOSYA, "utf8")) as Record<string, string>;
    for (const [k, v] of Object.entries(ham)) {
      if (typeof v === "string") fbOkunanGorseller.set(k, v);
    }
  } catch {
    /* bozuk önbellek yoksayılır */
  }
}

function fbOcrOnbellekKaydet(): void {
  try {
    const kayitlar = [...fbOkunanGorseller.entries()].slice(-2000);
    atomikYaz(OCR_ONBELLEK_DOSYA, JSON.stringify(Object.fromEntries(kayitlar)));
  } catch {
    /* disk yazma hatası taramayı durdurmasın */
  }
}

function gorselOnbellekAnahtari(url: string): string {
  try {
    const u = new URL(url);
    return u.pathname;
  } catch {
    return url.slice(0, 160);
  }
}

async function fbGorseliIndir(sayfa: Sayfa, url: string): Promise<{ buf: Buffer; mime: string } | null> {
  try {
    const istek = sayfa?.context?.()?.request;
    if (istek) {
      const r = await istek.get(url, { timeout: 15_000 });
      if (r.ok()) {
        const buf = Buffer.from(await r.body());
        const mime = String(r.headers()["content-type"] || "image/jpeg").split(";")[0] || "image/jpeg";
        if (buf.byteLength > 1000 && buf.byteLength <= FOTO_MAX_BAYT) return { buf, mime };
      }
    }
  } catch {
    /* yedek fetch'e düş */
  }
  const resp = await fetch(url, {
    headers: {
      Referer: "https://www.facebook.com/",
      "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const buf = Buffer.from(await resp.arrayBuffer());
  if (buf.byteLength <= 1000 || buf.byteLength > FOTO_MAX_BAYT) return null;
  const mime = resp.headers.get("content-type")?.split(";")[0] || "image/jpeg";
  return { buf, mime };
}

/** Sayfanın zaten aldığı yanıtlardan gönderi saatlerini biriktirir (ek istek yok). Her sayfada bir kez bağlanır. */
const sayfaHikayeleri = new WeakMap<object, FbHikaye[]>();
function hikayeDinle(sayfa: Sayfa): FbHikaye[] {
  const mevcut = sayfaHikayeleri.get(sayfa);
  if (mevcut) {
    mevcut.length = 0; // yeni grup: önceki grubun gönderileri karışmasın
    return mevcut;
  }
  const liste: FbHikaye[] = [];
  sayfaHikayeleri.set(sayfa, liste);
  sayfa.on("response", async (r: any) => {
    if (!/\/api\/graphql/.test(String(r.url()))) return;
    try {
      liste.push(...fbHikayeleriTopla(await r.text()));
    } catch {
      /* yanıt gövdesi artık yok (sayfa değişti) */
    }
  });
  return liste;
}

async function akisKartlariniOku(
  sayfa: Sayfa,
  kaydirma: number,
  ocrLimiti: number,
  hedefAnahtar?: string,
  /** true: adım sayısını akış belirler (eskiye gelince dur, yeni akıyorsa devam) */
  uyarlanir = false
): Promise<FbOrtakGonderi[]> {
  fbOcrOnbellekYukle();
  const tumGorulen = gorulenOku();
  const bilinenAnahtarlar = new Set<string>();
  if (hedefAnahtar) {
    for (const a of tumGorulen[hedefAnahtar] ?? []) bilinenAnahtarlar.add(a);
  } else {
    for (const liste of Object.values(tumGorulen)) {
      for (const a of liste) bilinenAnahtarlar.add(a);
    }
  }

  await sayfa.mouse.move(680, 450).catch(() => null);
  const toplanan = new Map<string, FbOrtakGonderi>();
  const hikayeler = sayfaHikayeleri.get(sayfa) ?? [];
  // İlk gönderiler sayfanın kendi içinde JSON olarak gelir
  const icJson: string[] = await sayfa
    .$$eval('script[type="application/json"]', (x: any[]) => x.map((e) => String(e.textContent || "")).filter((t) => t.includes("creation_time")))
    .catch(() => []);
  for (const j of icJson) hikayeler.push(...fbHikayeleriTopla(j));
  const zamanKaynagi = new Map<string, { metin: string; gorseller: string[] }>();
  const zamanDurumu = (zamanMs: number | null, yasMetni: string) => {
    if (zamanMs == null) return { zamanMs, tazeMi: fbGonderiTazeMi(yasMetni), bayatMi: fbGonderiBayatMi(yasMetni) };
    const bayatMi = Date.now() - zamanMs > FB_EN_ESKI_MS;
    return { zamanMs, tazeMi: !bayatMi, bayatMi };
  };
  let grupOcrSayac = 0;
  let ocrDegisti = false;

  const devaminiGorAc = async (): Promise<number> => {
    const tiklanan = await sayfa
      .evaluate(() => {
        let say = 0;
        const dugmeler = Array.from(document.querySelectorAll("div[role=button], span[role=button]"));
        for (const el of dugmeler) {
          if (el.closest?.("[aria-label*='yorum' i], [aria-label*='comment' i], form")) continue;
          const t = String((el as HTMLElement).innerText || "")
            .replace(/[\u200B-\u200F\uFEFF]/g, "")
            .replace(/^[\s…\u2026.·]+/, "")
            .trim();
          if (/^(Daha fazlasını gör|Daha fazla gör|Devamını Gör|Devamını gör|See more)$/i.test(t)) {
            try {
              (el as HTMLElement).click();
              say += 1;
            } catch {
              // yoksay
            }
          }
        }
        return say;
      })
      .catch(() => 0);
    return Number(tiklanan) || 0;
  };

  let oncekiYeni = 0;
  const adimTavani = uyarlanir ? KAYDIRMA_EN_FAZLA : kaydirma;
  for (let i = 0; i < adimTavani; i++) {
    // 1. geçiş + paylaşılan iç kartlar için 2. kısa geçiş (yorumlar hariç)
    const ilkTik = await devaminiGorAc();
    await bekle(ilkTik > 0 ? 850 : 450);
    if (ilkTik > 0) {
      const ikinciTik = await devaminiGorAc();
      if (ikinciTik > 0) await bekle(650);
    }

    const hamKartlar: {
      metin: string;
      baslik: string;
      zamanMetni: string;
      icBasliklar: string;
      yazarYorumMetni: string;
      linkler: string[];
      altMetinler: string[];
      gorselUrller: string[];
      grupId: string | null;
      grupAdi: string | null;
    }[] = await sayfa.$$eval(
      "div[role=feed] > div, div[role=main] div[role=article]",
      (kutular: any[]) =>
        kutular
          .filter((x) => {
            const etiket = String(x.getAttribute?.("aria-label") || "");
            if (/yorum|comment/i.test(etiket)) return false;
            if (x.getAttribute?.("role") === "article" && x.parentElement?.closest?.("div[role=article]")) {
              return false;
            }
            return true;
          })
          .map((x) => {
            const yorumMu = (el: any) =>
              Boolean(el?.closest?.("[aria-label*='yorum' i], [aria-label*='comment' i], form"));
            // innerText, çizilmemiş (ekran dışı) kutuda textContent gibi davranıp satır sonlarını yutuyor:
            // "ANKARA > SAMSUN TIR ANKARA > İST GÖZTEPE TIR" tek satır olunca liste ilanları kaçıyordu (18.12).
            // Satır sonu yoksa satırları DOM'dan kur (div/p/li ve br satır başı).
            const satirliMetin = (el: any): string => {
              const ic = String(el?.innerText || "");
              if (!el || ic.includes("\n")) return ic;
              let s = "";
              const gez = (n: any): void => {
                for (const c of Array.from(n?.childNodes || []) as any[]) {
                  if (c.nodeType === 3) s += String(c.nodeValue || "");
                  else if (c.nodeType === 1) {
                    const ad = String(c.tagName || "").toUpperCase();
                    if (ad === "BR") {
                      s += "\n";
                      continue;
                    }
                    if (ad === "SCRIPT" || ad === "STYLE") continue;
                    if (ad === "IMG") {
                      s += String(c.getAttribute?.("alt") || "");
                      continue;
                    }
                    const blok = ad === "DIV" || ad === "P" || ad === "LI";
                    if (blok) s += "\n";
                    gez(c);
                    if (blok) s += "\n";
                  }
                }
              };
              gez(el);
              const kurulan = s.replace(/[ \t\u00a0]+\n/g, "\n").replace(/\n[ \t\u00a0]+/g, "\n").replace(/\n{2,}/g, "\n").trim();
              return kurulan.includes("\n") ? kurulan : ic;
            };

            const mesajKutulari = (
              Array.from(
                x.querySelectorAll("div[data-ad-preview=message], div[data-ad-comet-preview=message]")
              ) as any[]
            ).filter((el) => !yorumMu(el));

            const mesajMetni = mesajKutulari
              .map((el) => satirliMetin(el).trim())
              .filter(Boolean)
              .join("\n");

            // Renkli arka planlı kartlar VEYA üst yazıyla yeniden paylaşılmış (repost) renkli/özel kartlar:
            // yorum kutuları ve mesajKutulari dışındaki yaprak div[dir=auto] satırlarını da topla ("VAN", "MUŞ" >=3 kr korunur).
            const ekDirAuto = (Array.from(x.querySelectorAll("div[dir=auto]")) as any[])
              .filter(
                (el) =>
                  !yorumMu(el) &&
                  !el.querySelector("div[dir=auto]") &&
                  !el.closest?.("div[data-ad-preview=message], div[data-ad-comet-preview=message]") &&
                  !el.closest?.("h2, h3, h4")
              )
              .map((el) => satirliMetin(el).trim())
              .filter(
                (s) =>
                  s.length >= 3 &&
                  !/^(Beğen|Yorum Yap|Paylaş|Gönder|Takip Et|Katıl|Yorum yaz\.\.\.|Tüm yorumları gör|Daha fazla yorum gör|En ilgili|Like|Comment|Share|Follow|Join|Write a comment\.\.\.|\d+\s*(beğeni|yorum|paylaşım|görünüm))$/i.test(
                    s
                  )
              );

            let metin = mesajMetni;
            if (!metin) {
              metin = [...new Set(ekDirAuto)].join("\n");
            } else if (ekDirAuto.length > 0) {
              const ekSatirlar = [...new Set(ekDirAuto)].filter((s) => s.length >= 6 && !metin.includes(s));
              if (ekSatirlar.length > 0) metin = `${metin}\n${ekSatirlar.join("\n")}`;
            }

            const linkler = (Array.from(x.querySelectorAll("a[href]")) as any[])
              .filter((a) => !yorumMu(a))
              .map((a) => String(a?.href || ""))
              .filter(Boolean);

            // Ortak akışta (groups/feed) kartın hangi gruba ait olduğunu üst başlık linklerinden çıkar
            let grupId: string | null = null;
            let grupAdi: string | null = null;
            const grupLinkleri = Array.from(x.querySelectorAll("a[href*='/groups/']")) as any[];
            for (const a of grupLinkleri) {
              if (yorumMu(a) || a.closest?.("div[data-ad-preview=message], div[data-ad-comet-preview=message]")) continue;
              const href = String(a?.href || "");
              const m = href.match(/facebook\.com\/groups\/([^/?#]+)(?:\/([^/?#]+))?/i);
              if (!m) continue;
              const adayId = m[1];
              const altYol = (m[2] || "").toLowerCase();
              if (
                !adayId ||
                /^(feed|discover|joins|create|search|notifications|settings|categories)$/i.test(adayId)
              ) {
                continue;
              }
              if (!grupId) grupId = adayId;
              if (adayId !== grupId) continue;
              if (!altYol && !grupAdi) {
                const hamAd = String(a.innerText || a.textContent || a.getAttribute?.("aria-label") || "")
                  .replace(/\s+/g, " ")
                  .replace(/En son .*?aktifti$/i, "")
                  .trim();
                if (
                  hamAd.length >= 4 &&
                  hamAd.length <= 140 &&
                  !/^(Grubu gör|Gruba git|Gruba katıl|Katıl|Katıldın|Ziyaret Et|Join|Joined|View group)$/i.test(hamAd)
                ) {
                  grupAdi = hamAd;
                }
              }
            }

            // Çoklu görsel desteği (kart başına en fazla 4 tablo/fotoğraf, srcset en yüksek çözünürlük + büyük svg image)
            const altMetinler: string[] = [];
            const gorselUrller: string[] = [];
            const gorulenPath = new Set<string>();
            const urlEkle = (adayUrl: string) => {
              if (!adayUrl || gorselUrller.length >= 4) return;
              if (!/(?:scontent|fbcdn\.net)/i.test(adayUrl)) return;
              if (/emoji|static\.xx\.fbcdn|rsrc\.php/i.test(adayUrl)) return;
              const temizAnahtar = adayUrl.split("?")[0];
              if (gorulenPath.has(temizAnahtar)) return;
              gorulenPath.add(temizAnahtar);
              gorselUrller.push(adayUrl);
            };

            const gorseller = Array.from(x.querySelectorAll("img")) as any[];
            for (const img of gorseller) {
              if (yorumMu(img)) continue;
              const srcset = String(img?.srcset || "").trim();
              let enBuyukSrc = String(img?.src || "");
              if (srcset) {
                const parcalar = srcset
                  .split(",")
                  .map((p) => p.trim().split(/\s+/)[0])
                  .filter(Boolean);
                if (parcalar.length > 0) enBuyukSrc = parcalar[parcalar.length - 1]!;
              }
              if (!enBuyukSrc || /emoji|static\.xx\.fbcdn|rsrc\.php/i.test(enBuyukSrc)) continue;
              const rect = img.getBoundingClientRect?.() || { width: 0, height: 0 };
              const w = Math.max(Number(img?.naturalWidth || 0), Number(img?.width || 0), Number(rect.width || 0));
              const h = Math.max(Number(img?.naturalHeight || 0), Number(img?.height || 0), Number(rect.height || 0));
              if (w < 140 && h < 140) continue; // 36-60px profil avatarlarını ele, 165px+ 3'lü/4'lü kolaj karelerini koru!

              const alt = String(img?.getAttribute?.("alt") || "").trim();
              if (alt.length >= 15 && !/profil resmi|profile picture/i.test(alt)) {
                altMetinler.push(
                  alt.replace(/^(Görselde şunlar olabilir:\s*|May be an image of\s*(?:text that says\s*)?)/i, "").trim()
                );
              }
              urlEkle(enBuyukSrc);
            }

            const svgGorseller = Array.from(x.querySelectorAll("svg image")) as any[];
            for (const sv of svgGorseller) {
              if (yorumMu(sv)) continue;
              const rect = sv.getBoundingClientRect?.() || { width: 0, height: 0 };
              const w = Math.max(Number(sv?.width?.baseVal?.value || 0), Number(rect.width || 0));
              const h = Math.max(Number(sv?.height?.baseVal?.value || 0), Number(rect.height || 0));
              if (w < 150 && h < 150) continue;
              const href = String(sv?.href?.baseVal || sv?.getAttribute?.("xlink:href") || sv?.getAttribute?.("href") || "");
              urlEkle(href);
            }

            // Kart yaşı: Facebook zaman damgasını düz metinde vermeyebiliyor (13.12: 7246 kartın hiçbirinin
            // yaşı okunamadı). Gönderinin kalıcı bağlantısındaki (ilk eşleşen, yorum değil) etiket/metin yedek kaynak.
            let zamanMetni = "";
            for (const a of Array.from(x.querySelectorAll("a[href]")) as any[]) {
              if (yorumMu(a)) continue;
              const href = String(a?.href || "");
              if (/comment_id=/i.test(href)) continue;
              if (!/\/posts\/|\/permalink\/|multi_permalinks|story_fbid|[?&]pcb\./i.test(href)) continue;
              const parca = [a.getAttribute?.("aria-label"), a.getAttribute?.("title"), a.innerText]
                .map((t: unknown) => String(t || "").replace(/\s+/g, " ").trim())
                .filter((t: string) => t.length > 0 && t.length <= 60);
              if (parca.length === 0) continue;
              zamanMetni = [...new Set(parca)].join(" · ");
              break;
            }

            // Zaman damgası + paylaşan adı (ilk 220 karakter) + varsa paylaşılan orijinal sayfa/kişi başlığı
            const tamIcMetin = String(x?.innerText || "");
            const ilkMesajYeri = metin ? tamIcMetin.indexOf(metin.slice(0, 25)) : -1;
            const ustKisim =
              ilkMesajYeri > 0 ? tamIcMetin.slice(0, ilkMesajYeri) : tamIcMetin.slice(0, 160);
            const icBasliklar = (Array.from(x.querySelectorAll("h2, h3, h4, strong")) as any[])
              .filter((el) => !yorumMu(el))
              .map((el) => String(el?.innerText || "").trim())
              .filter(Boolean)
              .join(" · ")
              .slice(0, 320);

            // Yalnız "Yazar / Author" rozeti taşıyan yorum kutusu varsa (gönderi sahibinin ilk yoruma bıraktığı numara!)
            const yazarYorumMetni = (
              Array.from(x.querySelectorAll("[aria-label*='yorum' i], [aria-label*='comment' i]")) as any[]
            )
              .map((el) => String(el?.innerText || "").trim())
              .filter((t) => /\b(Yazar|Author)\b/i.test(t))
              .slice(0, 2)
              .join("\n")
              .slice(0, 400);

            return {
              metin,
              baslik: ustKisim.slice(0, 220),
              zamanMetni,
              icBasliklar,
              yazarYorumMetni,
              linkler,
              altMetinler,
              gorselUrller,
              grupId,
              grupAdi,
            };
          })
    );

    for (const k of hamKartlar) {
      const disLinkler = [
        ...new Set(k.linkler.map((h) => fbDisBaglantiCoz(h)).filter((u): u is string => Boolean(u))),
      ];
      let hamGovde = k.metin
        .replace(/\s*(…\s*)?(Daha fazlasını gör|Daha fazla gör|Daha azını gör|Devamını Gör|Devamını gör|See more)\s*$/i, "")
        .trim();
      for (const link of disLinkler) {
        if (!hamGovde.includes(link)) {
          hamGovde = hamGovde ? `${hamGovde}\n${link}` : link;
        }
      }

      const anahtarKaynagi =
        hamGovde ||
        (k.gorselUrller.length > 0 ? k.gorselUrller.map(gorselOnbellekAnahtari).join("|") : "");
      if (anahtarKaynagi.length < 12) continue;
      const anahtar = gonderiAnahtari(anahtarKaynagi);
      const mevcutKayit = toplanan.get(anahtar);
      if (mevcutKayit && hamGovde.length <= mevcutKayit.metin.length) continue;

      // Önce kalıcı bağlantının zaman metni, sonra kart üst metni
      const yasMetni = k.zamanMetni ? `${k.zamanMetni} · ${k.baslik}` : k.baslik;
      const { zamanMs, tazeMi, bayatMi } = zamanDurumu(fbKartZamani(hikayeler, k.metin, k.gorselUrller), yasMetni);
      zamanKaynagi.set(anahtar, { metin: k.metin, gorseller: k.gorselUrller });
      const dahaOnceGoruldu = bilinenAnahtarlar.has(anahtar);
      let metin = hamGovde;
      let ocrBasarili = false;

      // Görsel tablo / çoklu fotoğraf ilanlarında (üstte uzun komisyoncu tanıtımı olsa bile rota satırı <4 ise) OCR ile oku!
      // Önceki turlarda gorulen.json'a girmiş eski gönderiler yeni OCR kotası yakmaz (yalnız disk önbelleğindeyse eklenir).
      if (
        !bayatMi &&
        k.gorselUrller.length > 0 &&
        (!metin ||
          rotaSatirSayisi(metin) < 4 ||
          new Set(illeriBul(metin)).size < 2 ||
          cepTelefonlariCikar(metin).length === 0)
      ) {
        for (const gUrl of k.gorselUrller) {
          const gAnahtar = gorselOnbellekAnahtari(gUrl);
          let ocrMetin = fbOkunanGorseller.get(gAnahtar);
          if (ocrMetin === undefined && !dahaOnceGoruldu && grupOcrSayac < ocrLimiti && fotoOkunabilir()) {
            grupOcrSayac += 1;
            try {
              const indirilen = await fbGorseliIndir(sayfa, gUrl);
              if (indirilen) {
                const okunan = await fotoMetni(indirilen.buf, indirilen.mime);
                ocrMetin = okunan || "";
                if (fbOkunanGorseller.size > 2000) {
                  const ilk = fbOkunanGorseller.keys().next().value;
                  if (ilk) fbOkunanGorseller.delete(ilk);
                }
                fbOkunanGorseller.set(gAnahtar, ocrMetin);
                ocrDegisti = true;
              }
            } catch {
              /* geçici ağ/OCR hatasını önbelleğe yazma ki sonraki turda tekrar denensin */
            }
          }
          if (ocrMetin) {
            ocrBasarili = true;
            metin = metin ? `${metin}\n${ocrMetin}` : ocrMetin;
          }
        }
      }

      // Facebook'un yarım otomatik alt metni YALNIZ gerçek OCR çalışmadıysa yedek olarak eklenir
      if (!ocrBasarili) {
        for (const alt of k.altMetinler) {
          if (alt && !metin.includes(alt.slice(0, 25))) {
            metin = metin ? `${metin}\n${alt}` : alt;
          }
        }
      }

      // Yedek telefon: 1) üst başlık + paylaşılan orijinal sayfa başlığı, 2) gönderi sahibinin ("Yazar") ilk yorumu
      if (cepTelefonlariCikar(metin).length === 0) {
        const yedekTeller = cepTelefonlariCikar(`${k.baslik}\n${k.icBasliklar}\n${k.yazarYorumMetni}`);
        if (yedekTeller.length > 0) {
          metin = metin ? `${metin}\nPaylasan: ${yedekTeller[0]}` : `Paylasan: ${yedekTeller[0]}`;
        }
      }

      if (metin.length < 15) continue;
      if (!mevcutKayit || metin.length > mevcutKayit.metin.length) {
        toplanan.set(anahtar, {
          metin,
          anahtar,
          tazeMi,
          bayatMi,
          zamanMs,
          grupId: k.grupId,
          grupAdi: k.grupAdi,
        });
      }
    }

    if (uyarlanir) {
      const simdiMs = Date.now();
      const eskiKart = [...toplanan.values()].filter(
        (g) => g.bayatMi || (bilinenAnahtarlar.has(g.anahtar) && gorulmeGecerliMi(gorulenZaman.get(g.anahtar), g.tazeMi, simdiMs, g.zamanMs))
      ).length;
      const yeniKart = toplanan.size - eskiKart;
      const devam = fbDevamKaydirilsinMi({ adim: i + 1, toplamKart: toplanan.size, eskiKart, sonAdimYeni: yeniKart - oncekiYeni });
      oncekiYeni = yeniKart;
      if (!devam) {
        console.log(`[facebook] kaydırma ${i + 1} adım: ${yeniKart} yeni, ${eskiKart} eski kart`);
        break;
      }
    }
    if (i < adimTavani - 1) {
      const dy = rastgele(2000, 2800);
      await sayfa.mouse.wheel(0, dy);
      await sayfa.evaluate((miktar: number) => window.scrollBy(0, miktar), dy).catch(() => null);
      await bekle(rastgele(2000, 3200));
    }
  }
  if (ocrDegisti) fbOcrOnbellekKaydet();
  // Yanıtı karttan sonra gelen gönderiler: saati bulunamayanlara son bir bakış
  for (const [anahtar, g] of toplanan) {
    const kaynak = zamanKaynagi.get(anahtar);
    if (g.zamanMs != null || !kaynak) continue;
    const zamanMs = fbKartZamani(hikayeler, kaynak.metin, kaynak.gorseller);
    if (zamanMs != null) Object.assign(g, zamanDurumu(zamanMs, ""));
  }
  return [...toplanan.values()];
}

/** Grubun en yeni gönderileri (kronolojik sırayla; renkli arka plan kartları + yazar başlığı telefonu + çoklu görsel OCR dahil). */
export async function grupGonderileri(sayfa: Sayfa, grupId: string, kaydirma?: number): Promise<FbGonderi[]> {
  hikayeDinle(sayfa);
  await sayfa.goto(`https://www.facebook.com/groups/${grupId}/?sorting_setting=CHRONOLOGICAL`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await bekle(rastgele(5000, 7000));
  oturumKontrol(sayfa);
  const kartlar = await akisKartlariniOku(sayfa, kaydirma ?? KAYDIRMA_OLAGAN, 10, grupId, kaydirma === undefined);
  return kartlar.map(({ metin, anahtar, tazeMi, bayatMi, zamanMs }) => ({ metin, anahtar, tazeMi, bayatMi, zamanMs }));
}

/**
 * Üye olunan TÜM Facebook gruplarının ortak kronolojik akışı (groups/feed).
 * 500 gruba kadar tek sayfa yüklemesiyle en yeni gönderileri anında yakalar.
 */
export async function ortakGrupAkisiOku(sayfa: Sayfa, kaydirma = 8): Promise<FbOrtakGonderi[]> {
  hikayeDinle(sayfa);
  await sayfa.goto("https://www.facebook.com/groups/feed/?sorting_setting=CHRONOLOGICAL", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await bekle(rastgele(5000, 7000));
  oturumKontrol(sayfa);
  return akisKartlariniOku(sayfa, kaydirma, 20);
}

export type FbBulunanGrup = {
  id: string;
  ad: string;
  herkeseAcik: boolean;
  uyeSayisi: number | null;
  uyeMi: boolean;
};

/** 43 illik aktif koridora odaklı dönüşümlü Facebook grup arama sorguları. */
export const FB_KESIF_SORGULARI: readonly string[] = [
  // 07.12 patron isteği: "X nakliyecileri" grupları en verimli — Ankara–İstanbul yolu üstündeki iller
  "ankara nakliyeciler",
  "istanbul nakliyeciler",
  "gebze nakliyeciler",
  "kocaeli nakliyeciler",
  "sakarya adapazarı nakliyeciler",
  "düzce nakliyeciler",
  "bolu nakliyeciler",
  "bursa nakliyeciler",
  "eskişehir nakliyeciler",
  "kırıkkale nakliyeciler",
  "ankara yük borsası",
  "istanbul yük borsası",
  // İstanbul Anadolu yakası / Kocaeli: dönüş yükü (06.12 patron isteği)
  "tuzla orhanlı nakliye yük",
  "pendik kartal tır yük",
  "dudullu ümraniye nakliye yük",
  "istanbul çıkışlı tır yük",
  "dilovası şekerpınar tır yük",
  "istanbul ankara tır yük",
  "ankara istanbul gebze yük",
  "bolu düzce tır yük",
  "sakarya hendek akyazı tır yük",
  "ankara sincan ostim tır yük",
  "ankara çıkışlı tır yük",
  "türkiye tır yük ilanları",
  "nakliye yük ilanları",
  "tır kamyon yük paylaşım",
  "ankara nakliye yük ilanları",
  "gebze kocaeli nakliye yük",
  "istanbul anadolu yakası yük",
  "konya nakliye tır yük",
  "bursa nakliye yük ilanları",
  "izmir ege nakliye yük",
  "mersin adana tır yük",
  "kayseri iç anadolu nakliye",
  "eskişehir bilecik nakliye yük",
  "sakarya düzce bolu yük",
  "tenteli açık tır yük",
  "açık dorse sal dorse yük ilanları",
  "açık kasa tır yük",
  "komple tır yük ilanları",
  "manisa nakliye yük",
  "çorum zonguldak nakliye",
  "afyon uşak kütahya nakliye",
  "tır garajı yük ilanları",
];

/** "42,5 B üye", "12B üye", "1,2 Mn üye", "3.400 üye" → yaklaşık üye sayısı. */
/** Ankara–İstanbul hattı grubu mu (Ankara, Bolu, Düzce, Sakarya, Kocaeli, İstanbul Anadolu): katılımda öne alınır */
export const ANADOLU_YAKASI_ADI = /ankara|bursa|eski[şs]ehir|bilecik|k[ıi]r[ıi]kkale|sincan|ostim|[ıi]vedik|bolu|d[üu]zce|sakarya|adapazar|hendek|akyaz[ıi]|tuzla|orhanl[ıi]|pendik|kartal|maltepe|dudullu|[üu]mraniye|samand[ıi]ra|sancaktepe|anadolu\s*yaka|kurtk[öo]y|gebze|dilovas[ıi]|[şs]ekerp[ıi]nar|[çc]ay[ıi]rova|dar[ıi]ca|kocaeli|izmit/i;

export function fbUyeSayisiCoz(metin: string): number | null {
  if (!metin) return null;
  const kisaltma = metin.match(/(\d+(?:[.,]\d+)?)\s*(Mn|milyon|M|B|bin|K)\s*(?:üye|uye|members?)/i);
  if (kisaltma) {
    const sayi = Number(kisaltma[1].replace(",", "."));
    if (!Number.isFinite(sayi) || sayi <= 0) return null;
    const birim = kisaltma[2].toLowerCase();
    const carpan = birim === "mn" || birim === "milyon" || birim === "m" ? 1_000_000 : 1_000;
    return Math.round(sayi * carpan);
  }
  const duz = metin.match(/(\d{1,3}(?:[.,]\d{3})+|\d+)\s*(?:üye|uye|members?)/i);
  if (duz) {
    const temiz = Number(duz[1].replace(/[.,]/g, ""));
    return Number.isFinite(temiz) && temiz > 0 ? temiz : null;
  }
  return null;
}

const YASAK_GRUP_SLUG = new Set([
  "feed",
  "discover",
  "joins",
  "create",
  "search",
  "notifications",
  "settings",
  "categories",
]);

const GECERSIZ_GRUP_ADI =
  /^(Grubu gör|Gruba git|Gruba katıl|Gruba Katıl|Katıl|Katıldın|İstek gönderildi|Ziyaret Et|Join|Join group|Joined|View group)$/i;

/** Facebook grup aramasında uygun grupları keşfeder (katılma tıklaması yapmaz, sıfır spam). */
export async function fbGruplariAra(sayfa: Sayfa, sorgu: string): Promise<FbBulunanGrup[]> {
  const url = `https://www.facebook.com/groups/search/groups_home/?q=${encodeURIComponent(sorgu)}`;
  await sayfa.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await bekle(rastgele(5200, 7500));
  oturumKontrol(sayfa);

  const bulunan = new Map<string, FbBulunanGrup>();
  for (let tur = 0; tur < 3; tur++) {
    const hamKartlar: { href: string; ad: string; kartMetni: string }[] = await sayfa.$$eval(
      "a[href*='/groups/']",
      (baglantilar: any[]) =>
        baglantilar.map((a: any) => {
          const href = String(a.href || "").split("?")[0].split("#")[0];
          const ad = String(a.textContent || "").trim();
          let kapsayici: any = a;
          for (let i = 0; i < 8 && kapsayici?.parentElement; i++) {
            kapsayici = kapsayici.parentElement;
            if (kapsayici.getAttribute?.("role") === "article") break;
            const yazi = String(kapsayici.innerText || "");
            if (
              yazi.length >= 45 &&
              yazi.length <= 900 &&
              /Herkese|Özel|Public|Private|üye|uye|members/i.test(yazi)
            ) {
              break;
            }
          }
          return {
            href,
            ad,
            kartMetni: String(kapsayici?.innerText || "").slice(0, 700),
          };
        })
    );

    for (const k of hamKartlar) {
      const m = k.href.match(/facebook\.com\/groups\/([^/?#]+)\/?$/);
      if (!m) continue;
      const id = m[1];
      if (!id || YASAK_GRUP_SLUG.has(id.toLowerCase())) continue;
      const ad = k.ad.replace(/En son .*?aktifti$/i, "").trim();
      if (!ad || ad.length < 4 || ad.length > 140 || GECERSIZ_GRUP_ADI.test(ad)) continue;

      const kart = k.kartMetni || "";
      const herkeseAcik =
        /Herkese\s*A[çc][ıi]k|Public\s*group|Public\s*·/i.test(kart) &&
        !/\bÖzel\s*grup\b|\bPrivate\s*group\b/i.test(kart);
      const uyeMi = /\b(Katıldın|Gruba git|Joined)\b/i.test(kart);
      const uyeSayisi = fbUyeSayisiCoz(kart);

      const mevcut = bulunan.get(id);
      if (!mevcut || (mevcut.uyeSayisi === null && uyeSayisi !== null)) {
        bulunan.set(id, { id, ad, herkeseAcik, uyeSayisi, uyeMi });
      }
    }

    await sayfa.mouse.wheel(0, rastgele(1600, 2500));
    await bekle(rastgele(1800, 2900));
  }

  return [...bulunan.values()];
}

export type FbKatilimSonucu =
  | "KATILDI"
  | "ISTEK_GONDERILDI"
  | "ZATEN_UYE"
  | "SORULU_ATLANDI"
  | "KISIT_UYARISI"
  | "BULUNAMADI";

export type FbCikisSonucu =
  | "CIKILDI"
  | "ZATEN_UYE_DEGIL"
  | "KISIT_UYARISI"
  | "BULUNAMADI";

export const FB_KISIT_KALIP =
  /çok hızlı|geçici olarak engellendi|bu özelliği şu anda kullanamazsın|daha sonra tekrar dene|temporarily blocked|you['’]re temporarily blocked|can['’]t use this feature right now|try again later/i;

/**
 * Tek bir Facebook grubuna insan hızında, spamsız katılma denemesi.
 * Uzun yazılı soru soran gruplara sahte cevap yazmaz (şikayet/ban önlemi), kapatıp geçer.
 */
export async function fbGrubaGuvenliKatil(sayfa: Sayfa, grupId: string): Promise<FbKatilimSonucu> {
  await sayfa.goto(`https://www.facebook.com/groups/${grupId}/`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await bekle(rastgele(4500, 7200));
  oturumKontrol(sayfa);

  await sayfa.mouse.wheel(0, rastgele(220, 480));
  await bekle(rastgele(1200, 2200));

  const govdeMetni: string = await sayfa
    .$eval("body", (b: any) => String(b?.innerText || "").slice(0, 4000))
    .catch(() => "");
  if (FB_KISIT_KALIP.test(govdeMetni)) return "KISIT_UYARISI";

  const zatenUye = await sayfa
    .locator("div[role=button], span")
    .filter({ hasText: /^(Katıldın|Gruba katıldın|Joined)$/i })
    .count();
  if (zatenUye > 0) return "ZATEN_UYE";

  const bekleyen = await sayfa
    .locator("div[role=button]")
    .filter({ hasText: /^(İstek gönderildi|İsteği İptal Et|Cancel Request|Pending)$/i })
    .count();
  if (bekleyen > 0) return "ISTEK_GONDERILDI";

  const katilBtn = sayfa
    .locator("div[role=button]")
    .filter({ hasText: /^(Gruba katıl|Gruba Katıl|Katıl|Join group|Join Group)$/i })
    .first();
  if ((await katilBtn.count()) === 0) return "BULUNAMADI";

  await katilBtn.click({ timeout: 5000 }).catch(() => null);
  await bekle(rastgele(3500, 5500));

  const sonrasiMetin: string = await sayfa
    .$eval("body", (b: any) => String(b?.innerText || "").slice(0, 4000))
    .catch(() => "");
  if (FB_KISIT_KALIP.test(sonrasiMetin)) return "KISIT_UYARISI";

  // Üyelik soruları penceresi açıldı mı?
  const dialog = sayfa.locator("div[role=dialog]").first();
  if ((await dialog.count()) > 0) {
    const soruAlanSayisi = await dialog
      .locator(
        "textarea, input[type=text], div[role=textbox], div[contenteditable='true'], div[role=radio], input[type=radio]"
      )
      .count();
    if (soruAlanSayisi > 0) {
      // Soru soran gruba rastgele/eksik cevap gönderme -> yönetici spam bildirir!
      const kapatBtn = dialog.locator("div[aria-label='Kapat'], div[aria-label='Close']").first();
      if ((await kapatBtn.count()) > 0) {
        await kapatBtn.click({ timeout: 2000 }).catch(() => null);
      } else {
        await sayfa.keyboard?.press?.("Escape").catch(() => null);
      }
      return "SORULU_ATLANDI";
    }
    // Sadece grup kuralları onay kutusu varsa işaretle ve gönder
    const kutular = await dialog.locator("div[role=checkbox], input[type=checkbox]").all();
    for (const kutu of kutular) {
      await kutu.click({ timeout: 1500 }).catch(() => null);
      await bekle(600);
    }
    const gonderBtn = dialog
      .locator("div[role=button]")
      .filter({ hasText: /^(Gönder|Submit|Kaydet|Devam)$/i })
      .first();
    if ((await gonderBtn.count()) > 0) {
      await gonderBtn.click({ timeout: 3000 }).catch(() => null);
      await bekle(rastgele(2500, 4000));
    }
  }

  const katildiSon = await sayfa
    .locator("div[role=button], span")
    .filter({ hasText: /^(Katıldın|Gruba katıldın|Joined)$/i })
    .count();
  return katildiSon > 0 ? "KATILDI" : "ISTEK_GONDERILDI";
}

/**
 * Verimsiz veya alakasız olduğu kanıtlanmış bir Facebook grubundan insan hızında çıkar.
 * Ana şahsi hesap koruması fbOturumAc() içinde kilitli olduğu için yalnızca yedek tarama hesabında çalışır.
 */
export async function fbGruptanCik(sayfa: Sayfa, grupId: string): Promise<FbCikisSonucu> {
  if (!grupId || grupId === FACEBOOK_ORTAK_HEDEF) return "BULUNAMADI";
  await sayfa.goto(`https://www.facebook.com/groups/${grupId}/`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await bekle(rastgele(4500, 7000));
  oturumKontrol(sayfa);

  const govdeMetni: string = await sayfa
    .$eval("body", (b: any) => String(b?.innerText || "").slice(0, 4000))
    .catch(() => "");
  if (FB_KISIT_KALIP.test(govdeMetni)) return "KISIT_UYARISI";

  const katildinBtn = sayfa
    .locator("div[role=main] div[role=button], div[role=button]")
    .filter({ hasText: /^(Katıldın|Gruba katıldın|Joined)$/i })
    .first();
  const katilBtnSayi = await sayfa
    .locator("div[role=main] div[role=button], div[role=button]")
    .filter({ hasText: /^(Gruba katıl|Gruba Katıl|Katıl|Join group|Join Group)$/i })
    .count();

  if ((await katildinBtn.count()) === 0 && katilBtnSayi > 0) {
    return "ZATEN_UYE_DEGIL";
  }

  // 1. yol: "Katıldın / Joined" butonuna basıp açılan menüden "Gruptan ayrıl" seç
  if ((await katildinBtn.count()) > 0) {
    await katildinBtn.scrollIntoViewIfNeeded().catch(() => null);
    await katildinBtn.click({ timeout: 5000 }).catch(() => null);
    await bekle(rastgele(1800, 2800));
  }

  let ayrilSecenegi = sayfa
    .locator("div[role=menuitem], div[role=menu] div[role=button], div[role=dialog] div[role=button]")
    .filter({ hasText: /^(Gruptan\s*(ayr[ıi]l|[çc][ıi]k)|Leave\s*group)/i })
    .first();

  // 2. yedek yol: üç nokta ("Daha fazla / More") menüsü
  if ((await ayrilSecenegi.count()) === 0) {
    const dahaFazla = sayfa
      .locator(
        "div[role=main] div[role=button][aria-label='Daha fazla'], div[role=main] div[role=button][aria-label='More'], div[role=main] div[role=button][aria-label='Grup ayarları']"
      )
      .first();
    if ((await dahaFazla.count()) > 0) {
      await dahaFazla.click({ timeout: 4000 }).catch(() => null);
      await bekle(rastgele(1800, 2800));
      ayrilSecenegi = sayfa
        .locator("div[role=menuitem], div[role=menu] div[role=button], div[role=dialog] div[role=button]")
        .filter({ hasText: /^(Gruptan\s*(ayr[ıi]l|[çc][ıi]k)|Leave\s*group)/i })
        .first();
    }
  }

  if ((await ayrilSecenegi.count()) === 0) return "BULUNAMADI";

  await ayrilSecenegi.click({ timeout: 5000 }).catch(() => null);
  await bekle(rastgele(2200, 3600));

  const dialog = sayfa.locator("div[role=dialog]").last();
  if ((await dialog.count()) > 0) {
    const onayBtn = dialog
      .locator("div[role=button]")
      .filter({ hasText: /^(Gruptan\s*(Ayr[ıi]l|[Çç][ıi]k)|Ayr[ıi]l|Leave\s*Group|Leave|Onayla|Confirm)$/i })
      .last();
    if ((await onayBtn.count()) > 0) {
      await onayBtn.click({ timeout: 5000 }).catch(() => null);
      await bekle(rastgele(3800, 5800));
    }
  }

  const sonrasiMetin: string = await sayfa
    .$eval("body", (b: any) => String(b?.innerText || "").slice(0, 4000))
    .catch(() => "");
  if (FB_KISIT_KALIP.test(sonrasiMetin)) return "KISIT_UYARISI";

  const kalanKatildin = await sayfa
    .locator("div[role=main] div[role=button]")
    .filter({ hasText: /^(Katıldın|Gruba katıldın|Joined)$/i })
    .count();
  return kalanKatildin === 0 ? "CIKILDI" : "BULUNAMADI";
}

/**
 * Sunucuda giriş: tarayıcı sunucunun sanal ekranında (DISPLAY, noVNC ile patrona gösterilir) AÇIK çalışır;
 * patron kendi şifresiyle girer (şifre kodda / bizde dolaşmaz). Girişten sonra oturum, okuyucunun kullandığı
 * aynı kimlikle (Linux Chrome UA, tr-TR, İstanbul) FB_OTURUM'a yazılır → oturum sunucuda doğduğu için dayanıklı.
 */
export async function fbUzakGiris(sureMs = 25 * 60 * 1000): Promise<{ ok: boolean; mesaj: string }> {
  const { chromium } = await playwright();
  const tarayici = await chromium.launch({
    headless: false,
    args: ["--disable-blink-features=AutomationControlled", "--no-sandbox", "--start-maximized", "--window-position=0,0", "--window-size=1366,900"],
  });
  try {
    const surum = String(tarayici.version?.() || "131.0.6778.85");
    const anaSurum = surum.split(".")[0] || "131";
    const ua = `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${surum} Safari/537.36`;
    const bag = await tarayici.newContext({
      locale: "tr-TR",
      timezoneId: "Europe/Istanbul",
      userAgent: ua,
      viewport: { width: 1366, height: 860 },
      extraHTTPHeaders: {
        "Accept-Language": "tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7",
        "Sec-CH-UA": `"Google Chrome";v="${anaSurum}", "Chromium";v="${anaSurum}", "Not_A Brand";v="24"`,
        "Sec-CH-UA-Mobile": "?0",
        "Sec-CH-UA-Platform": `"Linux"`,
      },
    });
    await bag.addInitScript(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => false });
    });
    const sayfa = await bag.newPage();
    await sayfa.goto("https://www.facebook.com/login/", { waitUntil: "domcontentloaded", timeout: 60000 });
    const bitis = Date.now() + sureMs;
    let tamamSayac = 0;
    while (Date.now() < bitis) {
      await new Promise((r) => setTimeout(r, 5000));
      const state = await bag.storageState().catch(() => null);
      const url = sayfa.url();
      const kontrol = state ? cerezListesiGecerliMi(state.cookies) : { gecerli: false, korunan: false, cUser: "" };
      if (kontrol.korunan) return { ok: false, mesaj: "Ana hesapla girildi — güvenlik gereği kaydedilmedi." };
      if (kontrol.gecerli && !/login|checkpoint|two_step|recover/i.test(url)) {
        // Giriş + doğrulama bitti; sayfa yerleşsin diye 3 ardışık kontrol (15 sn) bekle
        if (++tamamSayac >= 3) {
          atomikYaz(FB_OTURUM, JSON.stringify(state, null, 2), 0o600);
          return { ok: true, mesaj: `Oturum kaydedildi (hesap #${kontrol.cUser}).` };
        }
      } else tamamSayac = 0;
    }
    return { ok: false, mesaj: "Süre doldu, giriş yapılmadı." };
  } finally {
    await tarayici.close().catch(() => null);
  }
}
