/**
 * WhatsApp yük grubu okuyucu (Baileys bağlı cihaz, tarayıcı gerekmez).
 * Gelen grup mesajları Telegram ile aynı kuyruğa yazılır; AI cron işler.
 *
 * Env:
 *   WHATSAPP_TELEFON   eşleme numarası, ülke koduyla: 905xxxxxxxxx
 *   WHATSAPP_AUTH_DIR  oturum klasörü (varsayılan .wa-oturum) — gizli, commit edilmez
 *
 * İlk çalıştırmada eşleme kodu loga ve Telegram bildirim sohbetine düşer:
 * WhatsApp → Bağlı cihazlar → Cihaz bağla → "Telefon numarasıyla bağla".
 */
import makeWASocket, {
  Browsers,
  DisconnectReason,
  downloadMediaMessage,
  extractMessageContent,
  fetchLatestWaWebVersion,
  getBinaryNodeChild,
  getBinaryNodeChildren,
  normalizeMessageContent,
  proto,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState as dosyaOturumu,
  type BinaryNode,
  type SocketConfig,
  type WAMessage,
  type WASocket,
} from "baileys";
import ExcelJS from "exceljs";
import { rm } from "node:fs/promises";
import { AYAR_ANAHTARLARI, ayarOku } from "@/lib/ayarlar";
import { telegramGonder } from "@/lib/bildirim/telegram";
import { nabizYaz, waQrYaz, waYeniKodIstendiMi, type NabizDurum } from "@/lib/kaynaklar/daemonNabiz";
import { illeriBul } from "@/lib/iller";
import { ilinBolgesi } from "@/lib/bolgeler";
import { koridorIlleriCozumle } from "@/lib/koridor";
import { telefonlariCikar } from "@/lib/kaynaklar/onDedup";
import { cepTelefonNormalize, rotaSatirSayisi } from "@/lib/kaynaklar/onFiltre";
import { FOTO_MAX_BAYT, fotoMetni, fotoOkunabilir, fotoSayac } from "@/lib/kaynaklar/fotoOku";
import { SES_MAX_BAYT, SES_MAX_SN, sesMetni, sesOkunabilir } from "@/lib/kaynaklar/sesOku";
import { mesajlariKuyrugaAl, type GelenGrup } from "@/lib/kaynaklar/telegramUye";
import {
  aktifWhatsappGruplari,
  davetKapat,
  gonderenTelefonu,
  katilimHakkiKullan,
  katilimHakkiVarMi,
  hizSiniriHatasiMi,
  katilimiBugunDurdur,
  kisitKaydet,
  siradakiDavet,
  ayniSeriUyelik,
  davetSonaBirak,
  yukAciklamasiMi,
  SERI_EN_COK,
  SERI_SON_ONCELIK,
  siradakiKanalDavet,
  whatsappDavetleriniHasatEt,
  whatsappGruplariniEsitle,
  whatsappKanaliKaydet,
  whatsappMetni,
  whatsappTaramaIsaretle,
  yanlisKanalDavetleriniDuzelt,
  yukGrubuAdiMi,
  waCikildiIsaretle,
  waGirmeIsaretle,
  kanalVerimleri,
  verimliKanalKayitlari,
  waCikisAdaylari,
  girilmeyecekGrupAdiMi,
  giristeGereksizGrupAdiMi,
  uyelikBitenleriKapat,
  waCikisHakki,
  waPasifGrupMu,
  numaraKaydet,
  yeniNumaraMi,
} from "@/lib/kaynaklar/whatsapp";
import {
  noktaEkle,
  noktalariKaydet,
  noktalariYukle,
  temizlendi,
  temizlikAyari,
  temizlikIsleri,
} from "@/lib/kaynaklar/waTemizlik";
import {
  gelenOzelMesajiIsle,
  gorusmeGonderildi,
  gorusmeHata,
  siradakiGorusme,
  yazmaModu,
} from "@/lib/kaynaklar/waGorusme";

import { WA_HAT, hatAdi } from "@/lib/kaynaklar/waHat";
import {
  davetBirak,
  davetSahiplen,
  digerHatDavetleriniAc,
  doluDavetleriAc,
  doluGrupNotu,
  digerHatUyelikleri,
  elleGirilenGrubuAc,
  hatUyelikYaz,
  waCikildiNotDus,
  waGrupVerimi,
  WA_MIN_ILAN_14G,
} from "@/lib/kaynaklar/whatsapp";
import { cikistaPasifYap, digerHatUyeNotu, hatKaydirmaMs } from "@/lib/kaynaklar/waSahiplik";
/** Nabız adı: ana hat "whatsapp", ikinci numara "whatsapp:2". */
const NABIZ_AD = (WA_HAT ? `whatsapp:${WA_HAT}` : "whatsapp") as "whatsapp";
const AUTH_DIR = process.env.WHATSAPP_AUTH_DIR || ".wa-oturum";
/** Sohbet temizliği kontrol noktaları (oturum klasörünün yanında, commit edilmez) */
const TEMIZLIK_DOSYA = `${AUTH_DIR.replace(/[\\/]+$/, "")}-temizlik.json`;
const TEMIZLIK_MS = 3 * 60 * 60 * 1000;
const TELEFON = (process.env.WHATSAPP_TELEFON || "").replace(/\D/g, "");
/** Numara verilmemişse QR ile eşleşir (yük ekranında QR çıkar). */
const QR_MODU = !/^\d{10,15}$/.test(TELEFON);
const GRUP_ESITLEME_MS = 30 * 60 * 1000;
// 12.12 kısıt sonrası: 5 dk → 15 dk (her turda 30 kanal sorgusu fazla trafik)
const KANAL_TARAMA_MS = 15 * 60 * 1000;
const KANAL_CEK_ADET = 30;
/** Tur başına kanal: 160+ kanal ~30 dk'da bir dolaşılır (eskiden 25 → ~66 dk, çok paylaşan kanalda ilan kaçıyordu). */
const KANAL_TARAMA_TAVAN = 30;
/** Her turda mutlaka okunan en verimli kanal sayısı (geri kalanı sırayla dolaşılır). */
const KANAL_VERIMLI_HER_TUR = 20;
/** Cevapsız kanal sorgusu 60 sn beklemesin; tur 10 dk'yı aşmasın. */
const KANAL_SORGU_MS = 15_000;
const KANAL_PARALEL = 2;
/** Kanal adresine doğrudan sorgu (sunucu boş dönerse yedek). */
const KANAL_DOGRUDAN_DENE = process.env.WA_KANAL_DOGRUDAN !== "0";
const KANAL_DOGRUDAN_MS = 10_000;
const WA_SUNUCU = "s.whatsapp.net";
/** whatsmeow: hesabın katıldığı kanallar. Chrome/web sorgusu. */
const KANAL_LISTE_SORGUSU = "6388546374527196";
/** Çevrimdışıyken biriken eski mesajlar alınmaz (YENI_ILAN_MS = 4 saat ile uyumlu). */
const MAX_MESAJ_YASI_SN = 4 * 60 * 60;
/** Kanallar periyodik tarandığı için 4 saate kadar olan güncel ilanlar alınır. */
const MAX_KANAL_YASI_SN = 4 * 60 * 60;
const MIN_METIN = 15;
/** Kullanılmayan eşleme kodu sınırı; aşılınca bir saat beklenir (bildirim seli olmasın). */
const MAX_ESLEME_KODU = 5;
const ESLEME_BEKLEME_MS = 60 * 60 * 1000;

function log(...args: unknown[]) {
  console.log(`[whatsapp-daemon ${new Date().toISOString()}]`, ...args);
}

function uyari(...args: unknown[]) {
  console.warn(`[whatsapp-daemon ${new Date().toISOString()}]`, ...args);
}

type Logger = SocketConfig["logger"];

/**
 * Kütüphane günlüğü: uyarı/hatalar ve bağlantı yaşam döngüsü (ön anahtar, pasif/aktif,
 * çevrimdışı kuyruk) dosyaya yazılır. 22.11'de canlı grup akışı sessizce durdu ve
 * tamamen susturulmuş günlük yüzünden nedeni görülemedi.
 */
const BAILEYS_ONEMLI = /pre-?key|passive|offline|opened connection|Online|AwaitingInitialSync|buffer timeout|stream/i;
function sessizLogger(): Logger {
  const bos = () => {};
  const yaz = (seviye: string) => (o: unknown, m?: unknown) => {
    const metin = [typeof o === "string" ? o : JSON.stringify(o, (_k, v) => (v instanceof Error ? v.message : v)), typeof m === "string" ? m : ""]
      .join(" ")
      .replace(/\s+/g, " ")
      .slice(0, 300);
    if (seviye === "info" && !BAILEYS_ONEMLI.test(metin)) return;
    console.log(`[baileys ${seviye} ${new Date().toISOString()}] ${metin}`);
  };
  const l: Logger = {
    level: "info",
    child: () => l,
    trace: bos,
    debug: bos,
    info: yaz("info"),
    warn: yaz("warn"),
    error: yaz("error"),
  };
  return l;
}

async function bildir(metin: string) {
  const chatId = await ayarOku(AYAR_ANAHTARLARI.telegramChatId);
  if (!chatId) return;
  const sonuc = await telegramGonder(chatId, metin);
  if (!sonuc.basarili) uyari("Bildirim gönderilemedi:", sonuc.hata);
}

let gruplar = new Map<string, number>();
/** WhatsApp'ın verdiği GERÇEK üyelik listesi (DB'deki AKTIF kayıtlar eski numaradan kalmış olabilir). */
let uyeJidler = new Set<string>();
/** Üyelik listesi bu bağlantıda en az bir kez başarıyla okundu mu (boş liste ≠ okunamadı). */
let uyelikOkundu = false;
/** Bu hattın takip ettiği kanallar (son başarılı okumadan); null = bilinmiyor. */
let takipKanallar: Set<string> | null = null;
/** Kanal adı ve açıklaması. İlanda numara yoksa başlık/açıklamadaki irtibat kullanılır. */
const kanalAdlari = new Map<string, string>();
const kanalAciklamalari = new Map<string, string>();
let eslemeKoduSayisi = 0;
/** Panelde görünen bağlantı durumu; dakikada bir DB'ye yazılır. */
let durum: NabizDurum = "KOPTU";
let durumNot = "Başlıyor";

function durumAyarla(yeni: NabizDurum, not: string) {
  durum = yeni;
  durumNot = not;
  void nabizYaz(NABIZ_AD, durum, durumNot);
}
let alinan = 0;
let kuyruga = 0;

/** Grup katılımcılarından toplanan LID → 05xxxxxxxxx telefon haritası (Baileys'teki eksik TODO'yu tamamlar). */
const lidTelHaritasi = new Map<string, string>();
/** Kanal/grup fotoğraflarında aynı görseli tekrar tekrar OCR'a sokmamak için önbellek. */
const okunanFotolar = new Map<string, string | null>();

let sonKayipSayisi = -1;
/** Aynı kayıp grup sayısı art arda kaç eşitlemede görüldü (toplu kopuş değil, gerçek üyelik yok). */
let sabitKayipTur = 0;
async function gruplariEsitle(sock: WASocket) {
  try {
    const hepsi = await sock.groupFetchAllParticipating();
    const lidEslesmeleri: { lid: string; pn: string }[] = [];
    for (const g of Object.values(hepsi)) {
      for (const p of g.participants ?? []) {
        const pKayit = p as { id?: string; lid?: string; phoneNumber?: string; jid?: string };
        const lidAday = [pKayit.id, pKayit.lid].find((x) => x && x.endsWith("@lid"));
        const pnAday = [pKayit.phoneNumber, pKayit.jid, pKayit.id].find(
          (x) => x && x.endsWith("@s.whatsapp.net")
        );
        if (lidAday && pnAday) {
          const rakam = pnAday.split("@")[0].split(":")[0].replace(/\D/g, "");
          if (/^905\d{9}$/.test(rakam)) {
            lidTelHaritasi.set(lidAday, `0${rakam.slice(2)}`);
            lidEslesmeleri.push({ lid: lidAday, pn: pnAday });
          }
        }
      }
    }
    if (lidEslesmeleri.length > 0) {
      await sock.signalRepository?.lidMapping?.storeLIDPNMappings?.(lidEslesmeleri).catch(() => null);
    }
    const liste = Object.values(hepsi).map((g) => ({
      jid: g.id,
      ad: g.subject || "",
      uyeSayisi: g.size ?? g.participants?.length ?? null,
    }));
    uyeJidler = new Set(liste.map((g) => g.jid));
    uyelikOkundu = true;
    await hatUyelikYaz([...uyeJidler]);
    const digerHat = await digerHatUyelikleri().catch(() => new Set<string>());
    // Öbür hat üye diye kapatılan davetler: grup artık hiçbir hatta yoksa yeniden sıraya
    const acilan = await digerHatDavetleriniAc(new Set([...uyeJidler, ...digerHat])).catch(() => 0);
    if (acilan > 0) log(`Diğer hattın üyeliği biten ${acilan} davet yeniden sırada`);
    const dolu = await doluDavetleriAc().catch(() => 0);
    if (dolu > 0) log(`Dolu olan ${dolu} grup yeniden sırada (yer açıldı mı bakılacak)`);
    const yuk = await whatsappGruplariniEsitle(liste);
    gruplar = await aktifWhatsappGruplari();
    // Takipte görünen ama artık üyesi olmadığımız gruplar (yönetici çıkarmış / grup kapanmış)
    if (liste.length >= 50) {
      const uye = new Set(liste.map((g) => g.jid));
      // Başka okuyucu numaranın üye olduğu grup "kayıp" sayılmaz
      const kayip = [...gruplar.keys()].filter((j) => j.endsWith("@g.us") && !uye.has(j) && !digerHat.has(j));
      if (kayip.length !== sonKayipSayisi) {
        sonKayipSayisi = kayip.length;
        sabitKayipTur = 1;
        log(`Üyeliği biten grup: ${kayip.length} — ${kayip.slice(0, 400).join(",")}`);
      } else sabitKayipTur++;
      // Toplu kopuşta (grup listesi yarım geldi) yanlışlıkla kapatmasın: en çok 20 grup;
      // 20'den fazlası ancak liste 3 eşitlemede aynı kaldıysa (numara değişince eski gruplar): gerçekten üye değiliz
      if (kayip.length > 0 && (kayip.length <= 20 || sabitKayipTur >= 3)) {
        const kapanan = await uyelikBitenleriKapat(kayip);
        if (kapanan > 0) {
          for (const j of kayip) gruplar.delete(j);
          log(`Üyeliği biten ${kapanan} grup PASIF yapıldı`);
        }
      }
    }
    await whatsappTaramaIsaretle([...gruplar.values()]);
    log(`Gruplar: katılınan=${liste.length} yükGrubu=${yuk} takipte=${gruplar.size}`);
  } catch (e) {
    uyari("Grup eşitleme hatası:", e instanceof Error ? e.message : e);
  }
}

function kanalJidMi(id?: string | null): id is string {
  return Boolean(id?.endsWith("@newsletter"));
}

async function kanalKaydet(jid: string, ad?: string | null, aciklama?: string | null): Promise<void> {
  const id = await whatsappKanaliKaydet(jid, ad);
  if (id <= 0) return;
  gruplar.set(jid, id);
  const temiz = (ad || "").trim();
  if (temiz) kanalAdlari.set(jid, temiz);
  const temizAciklama = (aciklama || "").trim();
  if (temizAciklama) kanalAciklamalari.set(jid, temizAciklama);
}

function metinAlaniOku(deger: unknown): string {
  if (typeof deger === "string") return deger;
  if (deger && typeof deger === "object" && "text" in deger && typeof (deger as { text?: unknown }).text === "string") {
    return (deger as { text: string }).text;
  }
  return "";
}

function kanalAdiOku(satir: Record<string, unknown>): string {
  const dogrudan = metinAlaniOku(satir.name);
  if (dogrudan) return dogrudan;
  const thread = satir.thread_metadata;
  if (!thread || typeof thread !== "object") return "";
  return metinAlaniOku((thread as { name?: unknown }).name);
}

function kanalAciklamasiOku(satir: Record<string, unknown>): string {
  const dogrudan = metinAlaniOku(satir.description);
  if (dogrudan) return dogrudan;
  const thread = satir.thread_metadata;
  if (!thread || typeof thread !== "object") return "";
  return metinAlaniOku((thread as { description?: unknown }).description);
}

function kanalJidYap(id: string): string {
  const temiz = id.trim();
  return temiz.endsWith("@newsletter") ? temiz : `${temiz}@newsletter`;
}

/** Bağlı numaranın zaten takip ettiği kanallar. Sohbet listesinde görünmezler. */
async function takiptekiKanallar(
  sock: WASocket
): Promise<{ jid: string; ad: string; aciklama: string }[]> {
  const result = (await sock.query({
    tag: "iq",
    attrs: {
      id: sock.generateMessageTag(),
      type: "get",
      xmlns: "w:mex",
      to: WA_SUNUCU,
    },
    content: [
      {
        tag: "query",
        attrs: { query_id: KANAL_LISTE_SORGUSU },
        content: Buffer.from(JSON.stringify({ variables: {} }), "utf-8"),
      },
    ],
  })) as BinaryNode;
  const child = getBinaryNodeChild(result, "result");
  const ham = child?.content;
  if (!ham || Array.isArray(ham)) return [];
  const bayt =
    typeof ham === "string"
      ? Buffer.from(ham, "utf-8")
      : Buffer.isBuffer(ham)
        ? ham
        : Buffer.from(ham);
  const json = JSON.parse(bayt.toString("utf-8")) as {
    data?: { xwa2_newsletter_subscribed?: unknown };
    xwa2_newsletter_subscribed?: unknown;
    errors?: { message?: string }[];
  };
  if (json.errors?.length) {
    throw new Error(json.errors.map((e) => e.message || "kanal listesi").join(", "));
  }
  const liste =
    json.data?.xwa2_newsletter_subscribed ?? json.xwa2_newsletter_subscribed;
  if (!Array.isArray(liste)) return [];
  const cikti: { jid: string; ad: string; aciklama: string }[] = [];
  for (const satir of liste) {
    if (!satir || typeof satir !== "object") continue;
    const kayit = satir as Record<string, unknown>;
    const id =
      typeof kayit.id === "string"
        ? kayit.id
        : typeof kayit.newsletter_id === "string"
          ? kayit.newsletter_id
          : "";
    if (!id) continue;
    cikti.push({ jid: kanalJidYap(id), ad: kanalAdiOku(kayit), aciklama: kanalAciklamasiOku(kayit) });
  }
  return cikti;
}

function kanalYazisi(dugum: BinaryNode): proto.IMessage | null {
  const duz = getBinaryNodeChild(dugum, "plaintext");
  const icerik = duz?.content ?? dugum.content;
  if (!icerik || typeof icerik === "string" || Array.isArray(icerik)) {
    return typeof icerik === "string" ? { conversation: icerik } : null;
  }
  try {
    return proto.Message.decode(Buffer.from(icerik));
  } catch {
    return null;
  }
}

function kanalDugumleriniOku(result: BinaryNode, jid: string): WAMessage[] {
  const kok = getBinaryNodeChild(result, "messages") || result;
  const cikti: WAMessage[] = [];
  for (const d of getBinaryNodeChildren(kok, "message")) {
    const message = kanalYazisi(d);
    if (!message) continue;
    const ts = Number(d.attrs?.t || 0);
    cikti.push({
      key: {
        remoteJid: jid,
        id: d.attrs?.id || d.attrs?.server_id || `${jid}-${ts}`,
        fromMe: false,
      },
      messageTimestamp: ts,
      message,
    });
  }
  return cikti;
}

/**
 * Kanal gönderisinin metni. Sorgu kanalın kendi adresine gider;
 * s.whatsapp.net + message_updates yalnızca görüntülenme sayar.
 */
async function kanalIq(
  sock: WASocket,
  to: string,
  messagesAttrs: Record<string, string>,
  zamanMs = KANAL_SORGU_MS
): Promise<BinaryNode> {
  return (await sock.query(
    {
      tag: "iq",
      attrs: {
        id: sock.generateMessageTag(),
        type: "get",
        xmlns: "newsletter",
        to,
      },
      content: [{ tag: "messages", attrs: messagesAttrs }],
    },
    zamanMs
  )) as BinaryNode;
}

async function kanalMesajlariniCek(
  sock: WASocket,
  jid: string,
  adet: number
): Promise<WAMessage[]> {
  const adetYazi = String(adet);
  const sunucu = await kanalIq(sock, WA_SUNUCU, { type: "jid", jid, count: adetYazi })
    .then((r) => kanalDugumleriniOku(r, jid))
    .catch(() => [] as WAMessage[]);
  if (sunucu.length > 0 || !KANAL_DOGRUDAN_DENE) return sunucu;
  try {
    return kanalDugumleriniOku(await kanalIq(sock, jid, { count: adetYazi }, KANAL_DOGRUDAN_MS), jid);
  } catch {
    return [];
  }
}

let kanalTaramasiSuruyor = false;
/** Bu bağlantıda canlı güncellemesine abone olunan kanallar (bağlanınca sıfırlanır). */
const kanalAbone = new Set<string>();
/** Kanal taramasında sıradaki başlangıç (tavan aşılınca dönüşümlü) */
let kanalSira = 0;

/** Önceki tur bitmeden yenisi başlamaz (yavaş kanalda turlar üst üste binmesin). */
/** WA_KANAL=0 → bu hat kanal takip/tarama yapmaz (kanalları tek hat okusun, trafik ikiye katlanmasın). */
const KANAL_ACIK = process.env.WA_KANAL !== "0";

async function kanallariTara(sock: WASocket): Promise<void> {
  if (!KANAL_ACIK || kanalTaramasiSuruyor) return;
  kanalTaramasiSuruyor = true;
  try {
    await kanallariTaraTur(sock);
  } finally {
    kanalTaramasiSuruyor = false;
  }
}

async function kanallariTaraTur(sock: WASocket): Promise<void> {
  let bulunan = 0;
  let yukKanali = 0;
  try {
    const liste = await takiptekiKanallar(sock);
    bulunan = liste.length;
    takipKanallar = new Set(liste.map((k) => k.jid));
    for (const k of liste) {
      const numaraAdi = telefonlariCikar(`${k.ad} ${k.aciklama}`).length > 0;
      if (k.ad && !yukGrubuAdiMi(k.ad) && !yukGrubuAdiMi(k.aciklama) && !numaraAdi) continue;
      yukKanali += 1;
      await kanalKaydet(k.jid, k.ad || null, k.aciklama || null);
    }
    // Eski numaranın ilan çıkaran kanalları yeni numarada takip edilmiyorsa yeniden takip et (kanal hakkıyla, tur başına 1)
    try {
      const takipte = new Set(liste.map((k) => k.jid));
      for (const k of await verimliKanalKayitlari()) {
        if (takipte.has(k.jid)) continue;
        if (!(await katilimHakkiVarMi("kanal"))) break;
        await sock.newsletterFollow(k.jid);
        await katilimHakkiKullan("kanal");
        log(`Kanal yeniden takip edildi: ${k.ad} (14 günde ${k.ilan} ilan)`);
        break;
      }
    } catch (e) {
      uyari("Verimli kanal takip edilemedi:", e instanceof Error ? e.message.slice(0, 160) : e);
    }
    if (bulunan > 0 && yukKanali === 0) {
      log(
        `Kanal adı yük değil, atlandı: ${liste
          .slice(0, 8)
          .map((k) =>
            telefonlariCikar(k.ad).length > 0 ? "numara" : k.ad || "adsız"
          )
          .join(" | ")}`
      );
    }
  } catch (e) {
    uyari("Takip edilen kanallar okunamadı:", e instanceof Error ? e.message : e);
  }

  // Hep aynı ilk 25 kanal okunuyordu; sıra her turda kayar, hepsi sırayla okunur
  const tumKanallar = [...gruplar.keys()].filter(kanalJidMi);
  // İlan çıkaran kanallar her turda (5 dk) okunsun; eskiden 365 kanal sırayla dönünce iyi kanala saatte bir sıra geliyordu
  const verim = await kanalVerimleri(tumKanallar.map((j) => gruplar.get(j) ?? 0)).catch(() => new Map<number, number>());
  const verimli = tumKanallar
    .filter((j) => (verim.get(gruplar.get(j) ?? 0) ?? 0) > 0)
    .sort((a, b) => (verim.get(gruplar.get(b) ?? 0) ?? 0) - (verim.get(gruplar.get(a) ?? 0) ?? 0))
    .slice(0, KANAL_VERIMLI_HER_TUR);
  const verimliSet = new Set(verimli);
  const digerleri = tumKanallar.filter((j) => !verimliSet.has(j));
  if (kanalSira >= digerleri.length) kanalSira = 0;
  const sirali = [...digerleri.slice(kanalSira), ...digerleri.slice(0, kanalSira)].slice(0, Math.max(0, KANAL_TARAMA_TAVAN - verimli.length));
  kanalSira += sirali.length;
  const jidler = [...verimli, ...sirali];
  if (jidler.length === 0) {
    log(`Kanal taraması: takip=${bulunan} yükKanalı=0`);
    return;
  }
  let cekilen = 0;
  const kanalCek = async (jid: string) => {
    try {
      // Abonelik bağlantı başına bir kez yeter; her turda tekrarlamak gereksiz trafik
      if (!kanalAbone.has(jid)) {
        await sock.subscribeNewsletterUpdates(jid).catch(() => null);
        kanalAbone.add(jid);
      }
      const mesajlar = await kanalMesajlariniCek(sock, jid, KANAL_CEK_ADET);
      if (mesajlar.length === 0) return;
      cekilen += mesajlar.length;
      await mesajlariIsle(mesajlar);
    } catch (e) {
      uyari("Kanal çekilemedi:", kanalAdlari.get(jid) || jid, e instanceof Error ? e.message : e);
    }
  };
  for (let i = 0; i < jidler.length; i += KANAL_PARALEL) {
    await Promise.all(jidler.slice(i, i + KANAL_PARALEL).map(kanalCek));
  }
  await whatsappTaramaIsaretle(jidler.map((j) => gruplar.get(j) ?? 0)).catch(() => null);
  log(`Kanal taraması: hesapta=${bulunan} yük=${yukKanali} mesaj=${cekilen}`);
}

/** Hasattan gelen kanal linkine tur başına en çok 1 kanal takip eder; bozuk/zaten takipteki linkleri geçer. */
async function kanallaraGir(sock: WASocket): Promise<void> {
  if (!KANAL_ACIK) return;
  let takipEdilen = 0;
  for (let deneme = 0; deneme < 6 && takipEdilen < 1; deneme += 1) {
    if (!(await katilimHakkiVarMi("kanal"))) return;
    const aday = await siradakiKanalDavet();
    if (!aday) return;
    try {
      const meta = await sock.newsletterMetadata("invite", aday.kod);
      const ad = (meta?.name || "").trim();
      const aciklama = typeof (meta as { description?: unknown })?.description === "string"
        ? ((meta as { description: string }).description || "").trim()
        : "";
      if (!meta?.id) {
        await davetKapat(aday.id, ad || "WA kanal", "Kanal bulunamadı");
        continue;
      }
      if (gruplar.has(meta.id) && !(await yeniNumaraMi())) {
        await davetKapat(aday.id, ad || "WA kanal", "Zaten takipte");
        continue;
      }
      if (!aday.elle && (await waPasifGrupMu(meta.id))) {
        await davetKapat(aday.id, ad || "WA kanal", "Daha önce kapatılmış kanal — takip edilmedi");
        continue;
      }
      const numaraAdi = telefonlariCikar(`${ad} ${aciklama}`).length > 0;
      if (!aday.elle && ad && !yukGrubuAdiMi(ad) && !yukGrubuAdiMi(aciklama) && !numaraAdi) {
        await davetKapat(aday.id, ad, "Yük kanalı değil — takip edilmedi");
        log(`Kanal atlandı (yük değil): ${ad}`);
        continue;
      }
      await sock.newsletterFollow(meta.id);
      await katilimHakkiKullan("kanal");
      await kanalKaydet(meta.id, ad || meta.id, aciklama || null);
      await sock.subscribeNewsletterUpdates(meta.id).catch(() => null);
      await davetKapat(aday.id, ad || "WA kanal", "Takip edildi");
      log(`Kanal takip: ${ad || meta.id}`);
      takipEdilen += 1;
    } catch (e) {
      const mesaj = e instanceof Error ? e.message : String(e);
      if (hizSiniriHatasiMi(mesaj)) {
        await katilimiBugunDurdur("kanal");
        uyari("WhatsApp hız sınırı — bugün kanal takibi durdu:", mesaj.slice(0, 160));
        return;
      }
      if (/timed?\s*out|connection\s*closed|socket/i.test(mesaj)) {
        uyari("Kanal takibinde geçici bağlantı hatası (davet korundu):", mesaj.slice(0, 160));
        return;
      }
      await davetKapat(aday.id, "WA kanal", `Takip edilemedi: ${mesaj}`);
      uyari("Kanal takip edilemedi:", mesaj.slice(0, 160));
    }
  }
}

function katilimciJidBul(m: WAMessage): { participant?: string | null; participantAlt?: string | null } {
  const ustKatilimci = (m as { participant?: string | null }).participant ?? null;
  const altKatilimci = (m.key as { participantAlt?: string | null }).participantAlt ?? null;
  return {
    participant: m.key.participant || ustKatilimci,
    participantAlt: altKatilimci,
  };
}

function yedekGonderenTelefonu(m: WAMessage): string | null {
  const kat = katilimciJidBul(m);
  const tel = gonderenTelefonu(kat);
  if (tel) return tel;
  const gorunenAd = `${m.pushName || ""} ${(m as { verifiedBizName?: string | null }).verifiedBizName || ""}`;
  const profilTel = telefonlariCikar(gorunenAd)[0] || null;
  if (profilTel) return profilTel;
  const jid = m.key.remoteJid;
  const kanalBilgi = jid ? `${kanalAdlari.get(jid) || ""} ${kanalAciklamalari.get(jid) || ""}` : "";
  return telefonlariCikar(kanalBilgi)[0] || null;
}

/** Yurt dışı / kamyonet ağırlıklı, işe yaramayan gruplardan çık (günde en çok 2). */
async function gruplardanCik(sock: WASocket) {
  try {
    // Üyelik listesi okunmadan karar verilmez: boş küme "hiçbir gruba üye değiliz" demek değildir
    if (!uyelikOkundu) return;
    let hak = await waCikisHakki();
    // Tur başına en çok 1 çıkış: art arda çıkmak yeni numarada şüphe çeker
    let buTur = 1;
    const digerHat = await digerHatUyelikleri().catch(() => new Set<string>());
    for (const aday of await waCikisAdaylari()) {
      // Başka okuyucu numara bu grupta: ona dokunma (onun kararı)
      if (digerHat.has(aday.hedef) && !uyeJidler.has(aday.hedef)) continue;
      // Kanal: yalnız gerçekten takip eden hat takipten çıkar (bilinmiyorsa ya da takip etmiyorsa dokunma)
      if (aday.hedef.endsWith("@newsletter") && !takipKanallar?.has(aday.hedef)) continue;
      if (!aday.hedef.endsWith("@newsletter") && !uyeJidler.has(aday.hedef)) {
        // Üye değiliz (eski numaradan kalma kayıt). Okumadığımız grubun son 7 günü boştur; "az yük" denemez:
        // 18.12'de ANKARA NET (335 yük) gibi verimli gruplar böyle kara listeye düştü. Yalnız adı uygunsuzsa kapat.
        if (!girilmeyecekGrupAdiMi(aday.ad)) continue;
        await waGirmeIsaretle(aday);
        gruplar.delete(aday.hedef);
        log(`Girilmeyecek (üye değiliz): ${aday.ad} (${aday.sebep ?? ""})`);
        continue;
      }
      if (hak <= 0 || buTur <= 0) continue;
      buTur -= 1;
      if (aday.hedef.endsWith("@newsletter")) {
        await sock.newsletterUnfollow(aday.hedef);
        takipKanallar?.delete(aday.hedef);
      } else {
        await sock.groupLeave(aday.hedef);
        uyeJidler.delete(aday.hedef);
        await hatUyelikYaz([...uyeJidler]);
      }
      // Başka hat hâlâ üyeyse ortak kayıt AKTIF kalır (o hat okumaya devam eder, verimsizse kendi çıkar)
      if (cikistaPasifYap(aday.hedef, digerHat)) await waCikildiIsaretle(aday);
      else await waCikildiNotDus(aday, WA_HAT);
      gruplar.delete(aday.hedef);
      hak -= 1;
      const oran = Math.round(aday.oran * 100);
      const neden = aday.sebep ?? `3 günde ${aday.mesaj} mesajın %${oran}'i yurt dışı/kamyonet`;
      // Bilgi amaçlı: Telegram'a gitmez (Telegram yalnız arıza uyarıları için, 13.12)
      log(`Gruptan çıkıldı: ${aday.ad} (${neden})`);
    }
  } catch (e) {
    uyari("Gruptan çıkılamadı:", e instanceof Error ? e.message.slice(0, 160) : e);
  }
}

/** Tur başına en çok 2 yük grubuna girer; bozuk davet gelirse sıradakine geçer. */
async function davetlereGir(sock: WASocket) {
  let girilen = 0;
  for (let deneme = 0; deneme < 8 && girilen < 1; deneme += 1) {
    if (!(await katilimHakkiVarMi())) return;
    const aday = await siradakiDavet();
    if (!aday) return;
    // Atomik sahiplen: öbür hat aynı daveti aynı anda seçtiyse yalnız biri dener
    const isaret = await davetSahiplen(aday.id, aday.sonHata).catch(() => null);
    if (!isaret) continue;
    let grupAdi = "";
    try {
      const bilgi = await sock.groupGetInviteInfo(aday.kod);
      const ad = (bilgi.subject || "").trim();
      grupAdi = ad;
      if (bilgi.id && uyeJidler.has(bilgi.id)) {
        await davetKapat(aday.id, ad || "WA grup", "Zaten üye olunan grup");
        continue;
      }
      // Başka okuyucu numara zaten bu grupta: ikinci kez girme (hak boşa gitmesin)
      if (bilgi.id && (await digerHatUyelikleri().catch(() => new Set<string>())).has(bilgi.id)) {
        await davetKapat(aday.id, ad || "WA grup", digerHatUyeNotu(bilgi.id));
        continue;
      }
      // Geçmişi bilinen ve az yük getiren grup (patron 13.12: haftada 2'den az yük → girme)
      if (!aday.elle && bilgi.id) {
        const v = await waGrupVerimi(bilgi.id).catch(() => null);
        if (v?.bilinen && v.yasGun >= 10 && v.ilan14 < WA_MIN_ILAN_14G) {
          await davetKapat(aday.id, ad || "WA grup", `Az yük getiren grup (14 günde ${v.ilan14}) — girilmedi`);
          log(`Atlandı (az yük, 14 günde ${v.ilan14}): ${ad}`);
          continue;
        }
      }
      if (!aday.elle && bilgi.id && (await waPasifGrupMu(bilgi.id))) {
        await davetKapat(aday.id, ad || "adsız grup", "Daha önce çıkılmış grup — girilmedi");
        continue;
      }
      // Sahte (yem) ilan şebekesinin grupları: günlük katılma hakkını harcamasın
      if (!aday.elle && /s[üu]leyman\s*tan[ıi][şs][ıi]k/i.test(ad)) {
        await davetKapat(aday.id, ad, "Sahte ilan şebekesi grubu — girilmedi");
        continue;
      }
      const aciklama = typeof bilgi.desc === "string" ? bilgi.desc.trim() : "";
      const red = aday.elle
        ? null
        : (girilmeyecekGrupAdiMi(ad) ?? (giristeGereksizGrupAdiMi(ad) ? "Başka araç / şehir içi grubu" : null));
      if (red) {
        await davetKapat(aday.id, ad || "WA grup", `${red} — girilmedi`);
        log(`Atlandı (${red}): ${ad || aday.kod}`);
        continue;
      }
      // Adında yalnız Doğu / Güneydoğu / Karadeniz ili geçen grup (koridor ili yoksa): günlük hakkı harcamasın.
      // İzmir, Bursa, Konya gibi diğer bölge grupları girilir — İstanbul/Ankara yükü de paylaşıyorlar.
      if (!aday.elle) {
        const iller = [...new Set(illeriBul(ad, { sadeceIlAdi: true }))];
        if (iller.length > 0) {
          const koridor = new Set(koridorIlleriCozumle(await ayarOku(AYAR_ANAHTARLARI.aiKoridorIller)));
          const uzak = (il: string) => ["KARADENIZ", "DOGU_ANADOLU", "GUNEYDOGU"].includes(ilinBolgesi(il) ?? "");
          if (!iller.some((il) => koridor.has(il)) && iller.every(uzak)) {
            await davetKapat(aday.id, ad, `Doğu/Karadeniz grubu (${iller.join(", ")}) — girilmedi`);
            log(`Atlandı (Doğu/Karadeniz: ${iller.join(", ")}): ${ad}`);
            continue;
          }
        }
      }
      // 22.12: "kalabalık + adında il geçen gruba gir" istisnası kalktı; hasta bakıcı, e-fatura, emlak
      // grupları günlük 8 hakkı yiyordu. Adı ya da açıklaması yük grubu demeli.
      if (!aday.elle && !yukGrubuAdiMi(ad) && !yukAciklamasiMi(aciklama)) {
        await davetKapat(aday.id, ad || "adsız grup", "Yük grubu değil — girilmedi");
        log(`Atlandı (yük grubu değil): ${ad || aday.kod}`);
        continue;
      }
      // Ad süzgeçlerinden sonra: alakasız dolu grup kalıcı kapansın, yalnız yük grubu yeniden denensin
      if ((bilgi.size ?? 0) >= 1024) {
        await davetKapat(aday.id, ad || "WA grup", doluGrupNotu());
        log(`Atlandı (grup dolu): ${ad || aday.kod}`);
        continue;
      }
      // Aynı firmanın numaralı kopyaları (KYR 1-8, BALPINAR 2-10) aynı yükü tekrar eder: 2'den fazlası sona kalır
      if (!aday.elle && aday.oncelik > SERI_SON_ONCELIK) {
        const uyeler = new Set([...uyeJidler, ...(await digerHatUyelikleri().catch(() => new Set<string>()))]);
        if ((await ayniSeriUyelik(ad, uyeler)) >= SERI_EN_COK) {
          await davetSonaBirak(aday.id, ad);
          log(`Sona bırakıldı (kopya grup): ${ad}`);
          continue;
        }
      }
      await sock.groupAcceptInvite(aday.kod);
      await katilimHakkiKullan();
      await davetKapat(aday.id, ad, "Girildi");
      // Elle verilen link daha önce çıkılmış / "Girilmez" denmiş gruba aitse kayıt PASIF kalıp mesajlar atılıyordu
      if (aday.elle && bilgi.id) {
        const acildi = await elleGirilenGrubuAc(bilgi.id).catch(() => 0);
        if (acildi > 0) log(`Elle girilen grup yeniden takipte: ${ad}`);
      }
      log(`Gruba girildi: ${ad}`);
      girilen += 1;
    } catch (e) {
      const mesaj = e instanceof Error ? e.message : String(e);
      if (/resource[-_\s]?limit|participant[-_\s]?limit/i.test(mesaj)) {
        await davetKapat(aday.id, grupAdi || "WA grup", doluGrupNotu());
        uyari("Grup dolu (sıradakine geçiliyor):", mesaj.slice(0, 120));
        continue;
      }
      // Hız sınırı: davet bozuk değil, sırada kalsın; bugün başka gruba girme
      if (hizSiniriHatasiMi(mesaj)) {
        await davetBirak(aday.id, isaret, aday.sonHata).catch(() => null);
        await katilimiBugunDurdur("grup");
        uyari("WhatsApp hız sınırı — bugün grup katılımı durdu:", mesaj.slice(0, 160));
        if (girilen > 0) await gruplariEsitle(sock);
        return;
      }
      if (/timed?\s*out|connection\s*closed|socket/i.test(mesaj)) {
        await davetBirak(aday.id, isaret, aday.sonHata).catch(() => null);
        uyari("Grup katılımında geçici bağlantı hatası (davet korundu):", mesaj.slice(0, 160));
        if (girilen > 0) await gruplariEsitle(sock);
        return;
      }
      await davetKapat(aday.id, "WA davet", `Girilemedi: ${mesaj}`);
      uyari("Davet girilemedi (sıradakine geçiliyor):", mesaj.slice(0, 160));
      continue;
    }
  }
  if (girilen > 0) await gruplariEsitle(sock);
}

function sohbetKimlikleri(m: WAMessage): string[] {
  const ids = [m.key.remoteJid, m.key.remoteJidAlt].filter(
    (j): j is string => Boolean(j)
  );
  return [...new Set(ids)];
}

function grupSohbetiMi(ids: string[]): boolean {
  return ids.some((j) => j.endsWith("@g.us"));
}

function kanalSohbetiMi(ids: string[]): boolean {
  return ids.some((j) => j.endsWith("@newsletter"));
}

function kaynakIdBul(ids: string[]): number | null {
  for (const j of ids) {
    const id = gruplar.get(j);
    if (id) return id;
  }
  return null;
}

const fotoIstat = { denenen: 0, okunan: 0, hata: 0 };

function icMesajiAc(msg: proto.IMessage | null | undefined): proto.IMessage | null | undefined {
  let m = msg;
  for (let i = 0; i < 4 && m; i++) {
    if (m.associatedChildMessage?.message) {
      m = m.associatedChildMessage.message;
      continue;
    }
    if (m.groupStatusMessageV2?.message) {
      m = m.groupStatusMessageV2.message;
      continue;
    }
    if ((m as { groupStatusMessage?: { message?: proto.IMessage | null } }).groupStatusMessage?.message) {
      m = (m as { groupStatusMessage?: { message?: proto.IMessage | null } }).groupStatusMessage!.message!;
      continue;
    }
    if ((m as { commentMessage?: { message?: proto.IMessage | null } }).commentMessage?.message) {
      m = (m as { commentMessage?: { message?: proto.IMessage | null } }).commentMessage!.message!;
      continue;
    }
    if (m.editedMessage?.message) {
      m = m.editedMessage.message;
      continue;
    }
    if (m.protocolMessage?.editedMessage) {
      m = m.protocolMessage.editedMessage;
      continue;
    }
    const norm = normalizeMessageContent(m);
    if (norm && norm !== m) {
      m = norm;
      continue;
    }
    break;
  }
  return extractMessageContent(m) ?? normalizeMessageContent(m) ?? m;
}

function belgeGorselMime(doc: proto.Message.IDocumentMessage): string | null {
  const mime = (doc.mimetype || "").toLowerCase();
  if (/^image\/(jpeg|jpg|png|webp)$/.test(mime)) return mime === "image/jpg" ? "image/jpeg" : mime;
  const ad = (doc.fileName || doc.title || "").toLowerCase();
  const uz = ad.match(/\.(jpe?g|png|webp)$/)?.[1];
  if (!uz) return null;
  return uz === "png" ? "image/png" : uz === "webp" ? "image/webp" : "image/jpeg";
}

function belgeTabloTuru(doc: proto.Message.IDocumentMessage): "xlsx" | "csv" | null {
  const mime = (doc.mimetype || "").toLowerCase();
  const ad = (doc.fileName || doc.title || "").toLowerCase();
  if (ad.endsWith(".xlsx") || mime.includes("spreadsheetml")) return "xlsx";
  if (ad.endsWith(".csv") || mime === "text/csv") return "csv";
  return null;
}

function gorselMedyaBul(m: WAMessage) {
  const ic = icMesajiAc(m.message);
  if (ic?.imageMessage) {
    const w = Number(ic.imageMessage.width || 0);
    const h = Number(ic.imageMessage.height || 0);
    if (w > 0 && h > 0 && w < 180 && h < 110) return null; // ufak ikon/çıkartma
    return ic.imageMessage;
  }
  const headerImg = ic?.interactiveMessage?.header?.imageMessage;
  if (headerImg) return headerImg;
  const doc = ic?.documentMessage;
  if (doc && belgeGorselMime(doc)) return doc;
  return null;
}

function fotoOnbellekAnahtari(m: WAMessage, medya: { fileSha256?: Uint8Array | null; url?: string | null }): string {
  if (medya.fileSha256 && medya.fileSha256.length > 0) {
    return Buffer.from(medya.fileSha256).toString("hex");
  }
  return `${m.key.remoteJid || ""}:${m.key.id || medya.url || ""}`;
}

/** Alıntılanan mesaj yazısız bir yük tablosu fotoğrafıysa ("GÜNCEL" yanıtı için) önbellekten OCR metnini getirir. */
function alintiFotoMetniBul(m: WAMessage): string | null {
  const ic = icMesajiAc(m.message);
  const ctx =
    ic?.extendedTextMessage?.contextInfo ||
    ic?.imageMessage?.contextInfo ||
    ic?.videoMessage?.contextInfo ||
    ic?.documentMessage?.contextInfo ||
    ic?.contactMessage?.contextInfo ||
    ic?.contactsArrayMessage?.contextInfo;
  const q = ctx?.quotedMessage ? icMesajiAc(ctx.quotedMessage) : null;
  const qMedya = q?.imageMessage || (q?.documentMessage && belgeGorselMime(q.documentMessage) ? q.documentMessage : null);
  if (!qMedya?.fileSha256 || qMedya.fileSha256.length === 0) return null;
  const sha = Buffer.from(qMedya.fileSha256).toString("hex");
  return okunanFotolar.get(sha) || null;
}

/** Excel (.xlsx) veya .csv belge olarak atılan fabrika/komisyoncu yük listelerini 0 AI maliyetiyle okur. */
async function belgeTabloMetni(m: WAMessage): Promise<string | null> {
  const ic = icMesajiAc(m.message);
  const doc = ic?.documentMessage;
  if (!doc) return null;
  const tur = belgeTabloTuru(doc);
  if (!tur) return null;
  const boyut = Number(doc.fileLength ?? 0);
  if (boyut > 4 * 1024 * 1024) return null;
  try {
    const veri = (await Promise.race([
      downloadMediaMessage(
        { ...m, message: ic },
        "buffer",
        {},
        aktifSock ? { logger: aktifSock.logger, reuploadRequest: aktifSock.updateMediaMessage } : undefined
      ),
      new Promise<never>((_, red) => setTimeout(() => red(new Error("belge indirme zaman aşımı")), 25_000)),
    ])) as Buffer;
    if (!veri || veri.length === 0) return null;
    const alt = (doc.caption || doc.title || doc.fileName || "").trim();
    if (tur === "csv") {
      const yazi = veri.toString("utf8").split(/\r?\n/).slice(0, 80).join("\n").trim();
      return yazi ? (alt ? `${alt}\n${yazi}` : yazi) : null;
    }
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(veri as unknown as ArrayBuffer);
    const satirlar: string[] = [];
    for (const ws of wb.worksheets.slice(0, 2)) {
      ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
        if (rowNumber > 60 || satirlar.length >= 60) return;
        const degerler = (Array.isArray(row.values) ? row.values.slice(1) : [])
          .map((v) => {
            if (v == null) return "";
            if (typeof v === "object" && "text" in v) return String((v as { text: unknown }).text || "").trim();
            if (typeof v === "object" && "result" in v) return String((v as { result: unknown }).result || "").trim();
            return String(v).trim();
          })
          .filter(Boolean);
        if (degerler.length > 0) satirlar.push(degerler.join(" - "));
      });
    }
    if (satirlar.length === 0) return null;
    return alt ? `${alt}\n${satirlar.join("\n")}` : satirlar.join("\n");
  } catch {
    return null;
  }
}

/**
 * Yazısız (ya da kısa başlıklı) fotoğraf / görsel belge: ilan tablosu olabilir.
 * İndirip OCR'a okutur; geçici API/ağ hatalarında önbelleği zehirlemez (null yazmaz).
 * Ham OCR metni döndürür (gönderen JID telefonu sonradan albüm mirası kontrolünden sonra eklenir!).
 */
async function fotoIlanMetni(m: WAMessage): Promise<string | null> {
  const foto = gorselMedyaBul(m);
  if (!foto) return null;
  const anahtar = fotoOnbellekAnahtari(m, foto);
  if (okunanFotolar.has(anahtar)) {
    const kayitli = okunanFotolar.get(anahtar);
    if (!kayitli) return null;
    const alt = ("caption" in foto ? foto.caption || "" : "").trim();
    return alt ? `${alt}\n${kayitli}` : kayitli;
  }
  if (!fotoOkunabilir()) return null;
  const boyut = Number(foto.fileLength ?? 0);
  if (boyut > FOTO_MAX_BAYT) return null;
  fotoIstat.denenen += 1;
  try {
    const sifresiz = !foto.mediaKey || foto.mediaKey.length === 0;
    const adres = foto.url || (foto.directPath ? `https://mmg.whatsapp.net${foto.directPath}` : null);
    const veri = sifresiz
      ? adres
        ? Buffer.from(await (await fetch(adres, { signal: AbortSignal.timeout(30_000) })).arrayBuffer())
        : null
      : ((await Promise.race([
          downloadMediaMessage(
            { ...m, message: icMesajiAc(m.message) ?? m.message },
            "buffer",
            {},
            aktifSock ? { logger: aktifSock.logger, reuploadRequest: aktifSock.updateMediaMessage } : undefined
          ),
          new Promise<never>((_, red) => setTimeout(() => red(new Error("indirme zaman aşımı")), 30_000)),
        ])) as Buffer);
    if (!veri || veri.length > FOTO_MAX_BAYT) {
      return null;
    }
    const mime = "fileName" in foto ? belgeGorselMime(foto) || "image/jpeg" : foto.mimetype || "image/jpeg";
    const yazi = await fotoMetni(veri, mime);
    if (okunanFotolar.size > 2000) okunanFotolar.clear();
    // fotoMetni hata fırlatmadıysa görsel gerçekten okunmuştur (yazı yoksa null olarak önbelleklenebilir)
    okunanFotolar.set(anahtar, yazi ?? null);
    if (!yazi) return null;
    fotoIstat.okunan += 1;
    const alt = ("caption" in foto ? foto.caption || "" : "").trim();
    return alt ? `${alt}\n${yazi}` : yazi;
  } catch (e) {
    fotoIstat.hata += 1;
    if (fotoIstat.hata % 20 === 1) uyari("Fotoğraf okunamadı:", e instanceof Error ? ilkSatir(e.message) : e);
    return null;
  }
}

const sesIstat = { denenen: 0, okunan: 0, hata: 0 };
/** Sesli ilan (WhatsApp sesli mesaj) → yazı. Ses değilse / uzunsa / tavan dolduysa null. */
async function sesIlanMetni(m: WAMessage): Promise<string | null> {
  const ic = icMesajiAc(m.message) ?? m.message;
  const ses = ic?.audioMessage;
  if (!ses || !sesOkunabilir()) return null;
  const sn = Number(ses.seconds ?? 0);
  if (sn > SES_MAX_SN || Number(ses.fileLength ?? 0) > SES_MAX_BAYT) return null;
  sesIstat.denenen += 1;
  try {
    const veri = (await Promise.race([
      downloadMediaMessage(
        { ...m, message: ic },
        "buffer",
        {},
        aktifSock ? { logger: aktifSock.logger, reuploadRequest: aktifSock.updateMediaMessage } : undefined
      ),
      new Promise<never>((_, red) => setTimeout(() => red(new Error("ses indirme zaman aşımı")), 30_000)),
    ])) as Buffer;
    if (!veri || veri.length > SES_MAX_BAYT) return null;
    const yazi = await sesMetni(veri, ses.mimetype || "audio/ogg");
    if (!yazi) return null;
    sesIstat.okunan += 1;
    if (sesIstat.okunan % 10 === 1) log(`Sesli ilan okundu (${sesIstat.okunan}/${sesIstat.denenen}): ${yazi.slice(0, 80)}`);
    return yazi;
  } catch (e) {
    sesIstat.hata += 1;
    if (sesIstat.hata % 20 === 1) uyari("Ses okunamadı:", e instanceof Error ? ilkSatir(e.message) : e);
    return null;
  }
}

/** Teşhis sayaçları (saatlik log). */
const akis = { grup: 0, cozulemedi: 0, metinsiz: 0, kurtarilan: 0, lidTel: 0, nedenler: new Map<string, number>() };
/** Bağlı soket: gizli kimlik (LID) → telefon eşlemesi için. */
let aktifSock: WASocket | null = null;
/** "1234@lid" veya "@hosted.lid" → "05xxxxxxxxx"; bulunamazsa null. */
async function lidTelefonu(katilimci?: string | null, yedek?: string | null): Promise<string | null> {
  for (const aday of [katilimci, yedek]) {
    if (!aday || (!aday.endsWith("@lid") && !aday.endsWith("@hosted.lid"))) continue;
    const lidSaf = aday.replace(/@hosted\.lid$/, "@lid");
    const haritadan = lidTelHaritasi.get(lidSaf) || lidTelHaritasi.get(aday);
    if (haritadan) return haritadan;
    if (!aktifSock) continue;
    try {
      const pn = await aktifSock.signalRepository.lidMapping.getPNForLID(lidSaf);
      const rakam = (pn || "").split("@")[0].split(":")[0].split("_")[0].replace(/\D/g, "");
      const norm = cepTelefonNormalize(rakam);
      if (norm) {
        lidTelHaritasi.set(lidSaf, norm);
        return norm;
      }
    } catch {
      /* sıradaki aday */
    }
  }
  return null;
}
/** Şifresi çözülemeyen mesaj kimlikleri: gönderen yeniden yollayınca "kurtarılan" sayılır (gerçek kayıp ölçülsün). */
const cozulemeyenler = new Map<string, number>();
/** Son grup mesajının geldiği an: uzun süre sessizlik = canlı akış durmuş, bağlantı yenilenir. */
let sonGrupMesaji = Date.now();
let kisitBildirildi = false;
let kisitDenemesi = 0;
/** Açılamadan art arda kopma sayısı: 5 sn'de bir sonsuz deneme WhatsApp'ta şüphe çeker → artan bekleme (en çok 15 dk). */
let ardisikKopma = 0;
function kopmaBeklemesi(n: number): number {
  if (n <= 1) return 5000;
  return Math.min(15 * 60 * 1000, 5000 * 2 ** (n - 1));
}
const SESSIZLIK_MS = Number(process.env.WA_SESSIZLIK_DK || 10) * 60 * 1000;
/** Çoklu fotoğraf albümünde 1. mesajdaki telefonu 2 dk boyunca aynı gönderenin numarasız 2./3. görseline miras ver. */
const sonGonderenTel = new Map<string, { tel: string; ms: number }>();
/** Gönderenin numarasız attığı ilanın hemen arkasından (90 sn içinde) attığı kartvizit/numarayı birleştirmek için. */
const sonNumarasizMesaj = new Map<string, { metin: string; ms: number }>();

async function mesajlariIsle(mesajlar: WAMessage[]) {
  const simdiSn = Math.floor(Date.now() / 1000);
  const grupBazli = new Map<number, GelenGrup["mesajlar"]>();

  for (const m of mesajlar) {
    const ids = sohbetKimlikleri(m);
    const grupMu = grupSohbetiMi(ids);
    const kanalMu = kanalSohbetiMi(ids);
    if (grupMu && !m.key.fromMe) {
      // Teşhis: grup mesajı geldi ama çözülemedi mi (şifre anahtarı yok)?
      akis.grup += 1;
      sonGrupMesaji = Date.now();
      if (m.messageStubType === 2 || (!m.message && m.messageStubParameters?.length)) {
        akis.cozulemedi += 1;
        if (m.key.id) cozulemeyenler.set(m.key.id, Date.now());
        const neden = String(m.messageStubParameters?.[0] ?? "-").slice(0, 40);
        akis.nedenler.set(neden, (akis.nedenler.get(neden) ?? 0) + 1);
      } else {
        if (m.key.id && cozulemeyenler.delete(m.key.id)) akis.kurtarilan += 1;
        if (!whatsappMetni(m.message)) akis.metinsiz += 1;
      }
    }
    // Gönderen bilgisi olmayan grup mesajı temizlik noktası olamaz (kütüphane reddeder)
    if (grupMu && m.key.id && (m.key.fromMe || m.key.participant)) {
      // Eski mesaj temizliği için "buraya kadar sil" noktası
      noktaEkle(ids.find((j) => j.endsWith("@g.us"))!, {
        id: m.key.id,
        participant: m.key.participant ?? null,
        fromMe: m.key.fromMe ?? false,
        ts: Number(m.messageTimestamp ?? 0),
      });
    }
    if (!grupMu && !kanalMu && !m.key.fromMe) {
      const ozel = ids.find((j) => j.endsWith("@s.whatsapp.net")) || null;
      const yazi = whatsappMetni(m.message);
      if (ozel && yazi) {
        await gelenOzelMesajiIsle(ozel, yazi).catch((e) => {
          uyari("Özel cevap işlenemedi:", e instanceof Error ? e.message : e);
        });
      }
    }
    if ((!grupMu && !kanalMu) || m.key.fromMe || ids.length === 0) continue;
    const ham = whatsappMetni(m.message);
    if (ham) {
      await whatsappDavetleriniHasatEt(ham, "WA mesaj").catch(() => null);
      if (ham.includes("t.me/")) {
        import("@/lib/kaynaklar/linkHasat")
          .then(({ linkleriHasatEt, hasatLinkleriniKaydet }) => {
            const tgLinkler = linkleriHasatEt(ham).filter((l) => l.tur === "TME_INVITE");
            if (tgLinkler.length > 0) {
              return hasatLinkleriniKaydet(tgLinkler, { id: kaynakIdBul(ids) ?? 0, ad: "WA hasat" });
            }
            return null;
          })
          .catch(() => null);
      }
    }
    let kaynakId = kaynakIdBul(ids);
    if (!kaynakId && kanalMu) {
      const kanalJid = ids.find((j) => j.endsWith("@newsletter"))!;
      kaynakId = await whatsappKanaliKaydet(kanalJid);
      for (const j of ids) gruplar.set(j, kaynakId);
    }
    if (!kaynakId) continue;
    for (const j of ids) gruplar.set(j, kaynakId);
    const zaman = Number(m.messageTimestamp ?? 0);
    const maxYas = kanalMu ? MAX_KANAL_YASI_SN : MAX_MESAJ_YASI_SN;
    if (zaman > 0 && simdiSn - zaman > maxYas) continue;
    const kat = katilimciJidBul(m);
    let metin = whatsappMetni(m.message as Parameters<typeof whatsappMetni>[0], 0, kat.participantAlt || kat.participant);

    // Eski yük tablosu fotoğrafını alıntılayıp "GÜNCEL / 0532..." yazıldıysa alıntıdaki fotoğrafın OCR metnini birleştir!
    const alintiFoto = alintiFotoMetniBul(m);
    if (alintiFoto && (!metin || metin.length < 240 || new Set(illeriBul(metin)).size < 2)) {
      metin = metin ? `${alintiFoto}\n${metin}` : alintiFoto;
    }

    // Excel (.xlsx) veya CSV belge olarak atılan yük tablolarını oku
    if (!metin || rotaSatirSayisi(metin) < 2) {
      const tabloYazi = await belgeTabloMetni(m);
      if (tabloYazi) metin = tabloYazi;
    }

    // Görsel tablo / fotoğraf varsa ve altındaki yazı çok satırlı bir rota listesi değilse (<4 rota satırı)
    // gönderen telefonu eklenmeden ÖNCE görseli OCR ile oku!
    const gorselVar = Boolean(gorselMedyaBul(m));
    if (
      !metin ||
      (gorselVar &&
        (rotaSatirSayisi(metin) < 4 ||
          new Set(illeriBul(metin)).size < 2 ||
          telefonlariCikar(metin).length === 0))
    ) {
      const fotoYazi = await fotoIlanMetni(m);
      if (fotoYazi) metin = fotoYazi;
    }
    // Sesli ilan: yazısı yoksa sesi yazıya çevir
    if (!metin) {
      const sesYazi = await sesIlanMetni(m);
      if (sesYazi) metin = sesYazi;
    }
    if (!metin) continue;
    if (metin.length < 10 && illeriBul(metin).length === 0 && telefonlariCikar(metin).length === 0) continue;

    const gonderenKimlik = kat.participant || kat.participantAlt || "";
    const gonderenAnahtar = `${kaynakId}:${gonderenKimlik || m.key.remoteJid || ""}`;
    const acikTeller = telefonlariCikar(metin);

    // Açık telefon varsa: 1) albüm mirası için kaydet, 2) 90 sn önce numarasız ilan atıldıysa ve bu mesajda il yoksa birleştir!
    if (acikTeller.length > 0 && gonderenKimlik) {
      if (sonGonderenTel.size > 1500) {
        for (const [k, v] of sonGonderenTel) if (Date.now() - v.ms > 120_000) sonGonderenTel.delete(k);
      }
      sonGonderenTel.set(gonderenAnahtar, { tel: acikTeller[0], ms: Date.now() });

      if (illeriBul(metin).length === 0) {
        const oncekiNumarasiz = sonNumarasizMesaj.get(gonderenAnahtar);
        if (oncekiNumarasiz && Date.now() - oncekiNumarasiz.ms <= 90_000) {
          metin = `${oncekiNumarasiz.metin}\n${metin}`;
          sonNumarasizMesaj.delete(gonderenAnahtar);
        }
      }
    }

    // Açık telefon yoksa: 1) aynı gönderenin son 2 dk albüm telefonu, 2) gönderen JID/profil/kanal, 3) LID eşlemesi
    if (acikTeller.length === 0) {
      const sonTelKayit = gonderenKimlik ? sonGonderenTel.get(gonderenAnahtar) : undefined;
      const mirasTel = sonTelKayit && Date.now() - sonTelKayit.ms <= 120_000 ? sonTelKayit.tel : null;
      const tel =
        mirasTel ||
        yedekGonderenTelefonu(m) ||
        (grupMu ? await lidTelefonu(kat.participant, kat.participantAlt) : null);
      if (tel) {
        metin = `${metin}\nPaylasan: ${tel}`;
        akis.lidTel += 1;
      } else if (grupMu && gonderenKimlik && illeriBul(metin).length > 0) {
        if (sonNumarasizMesaj.size > 1000) {
          for (const [k, v] of sonNumarasizMesaj) if (Date.now() - v.ms > 90_000) sonNumarasizMesaj.delete(k);
        }
        sonNumarasizMesaj.set(gonderenAnahtar, { metin, ms: Date.now() });
      }
    }
    const liste = grupBazli.get(kaynakId) ?? [];
    liste.push({ mesajId: null, metin, gonderenUserId: null, zaman: zaman > 0 ? new Date(zaman * 1000) : null });
    grupBazli.set(kaynakId, liste);
  }
  if (grupBazli.size === 0) return;

  // HistorySync ters kronolojik gelebildiği için her grubun mesajlarını eskiden yeniye sırala (slice(-200) en yenileri korusun)
  const gelen: GelenGrup[] = [...grupBazli].map(([id, liste]) => ({
    id,
    mesajlar: liste.sort((a, b) => (a.zaman?.getTime() ?? 0) - (b.zaman?.getTime() ?? 0)),
  }));
  try {
    // Veritabanı anlık koparsa mesajlar kaybolmasın: bir kez daha dene
    // Veritabanı kesintisi birkaç dakika sürebiliyor (30 Kasım 07:56–08:00'de 5 parti düştü):
    // 3 sn, 15 sn, 45 sn, 90 sn arayla dört kez daha dene.
    const beklemeler = [3000, 15000, 45000, 90000];
    let rapor: Awaited<ReturnType<typeof mesajlariKuyrugaAl>> | null = null;
    for (let d = 0; ; d++) {
      try {
        rapor = await mesajlariKuyrugaAl(gelen);
        break;
      } catch (e) {
        if (d >= beklemeler.length) throw e;
        uyari(`Kuyruğa yazma: ${d + 1}. deneme olmadı, ${beklemeler[d] / 1000} sn sonra tekrar`);
        await new Promise((c) => setTimeout(c, beklemeler[d]));
      }
    }
    alinan += rapor.alinan;
    kuyruga += rapor.kuyruga;
    if (rapor.kuyruga > 0) log(`Kuyruğa: ${rapor.kuyruga}/${rapor.alinan} (grup=${rapor.grup})`);
  } catch (e) {
    uyari("Kuyruğa yazma hatası:", e instanceof Error ? e.message : e);
  }
}

let temizlikSuruyor = false;

/**
 * Yük gruplarında 2 günden eski mesajları temizler (gruptan çıkmaz).
 * Ayar `wa_sohbet_temizle` kapalıysa hiçbir şey yapmaz.
 */
async function eskiSohbetleriTemizle(sock: WASocket): Promise<void> {
  if (temizlikSuruyor) return;
  temizlikSuruyor = true;
  try {
    const suzgec = await temizlikAyari();
    if (suzgec === null) return;
    const hepsi = await sock.groupFetchAllParticipating();
    const liste = Object.values(hepsi).map((g) => ({ jid: g.id, ad: g.subject || "" }));
    const isler = temizlikIsleri(liste, suzgec, Math.floor(Date.now() / 1000));
    let tamam = 0;
    for (const is of isler) {
      try {
        await sock.chatModify(
          {
            clear: true,
            lastMessages: [
              {
                key: { remoteJid: is.jid, id: is.nokta.id, participant: is.nokta.participant ?? undefined, fromMe: Boolean(is.nokta.fromMe) },
                messageTimestamp: is.nokta.ts,
              },
            ],
          },
          is.jid
        );
        temizlendi(is.jid, is.nokta);
        tamam += 1;
      } catch (e) {
        uyari("Sohbet temizlenemedi:", is.ad, e instanceof Error ? e.message : e);
      }
      // WhatsApp'a art arda yüklenmeyelim
      await new Promise((r) => setTimeout(r, 3000));
    }
    await noktalariKaydet(TEMIZLIK_DOSYA);
    log(`Sohbet temizliği: ${suzgec ? `"${suzgec}" ` : ""}aday=${isler.length} temizlenen=${tamam}${tamam ? ` (${isler.slice(0, 5).map((i) => i.ad).join(" | ")})` : ""}`);
  } catch (e) {
    uyari("Sohbet temizliği hatası:", e instanceof Error ? e.message : e);
  } finally {
    temizlikSuruyor = false;
  }
}

/** Kuyruktaki bir soruyu gönderir. Kota ve ara lib tarafında. */
async function gorusmeleriYurut(sock: WASocket) {
  // 24.10: WhatsApp bağlı cihazı otomatik yazıya kilitledi. "buton" modunda yalnız patronun
  // butonla sorduğu ilanlar gider (günlük tavan + aralık lib'de; yazıyor… görünür, insan gibi).
  const mod = yazmaModu();
  if (mod === "kapali") return;
  if (gorusmeSuruyor) return;
  gorusmeSuruyor = true;
  try {
    await gorusmeGonder(sock, mod);
  } finally {
    gorusmeSuruyor = false;
  }
}

let gorusmeSuruyor = false;

async function gorusmeGonder(sock: WASocket, mod: "oto" | "buton") {
  const sira = await siradakiGorusme(mod).catch((e) => {
    uyari("Soru kuyruğu okunamadı:", e instanceof Error ? e.message : e);
    return null;
  });
  if (!sira) return;
  try {
    const kontrol = await sock.onWhatsApp(sira.e164);
    const hedef = kontrol?.find((k) => k.exists);
    if (!hedef) {
      await gorusmeHata(sira.id, "Bu numarada WhatsApp yok");
      log(`Yazılmadı #${sira.id}: WhatsApp yok`);
      return;
    }
    if (mod === "buton") {
      // İnsan gibi: önce "yazıyor…", metin uzunluğuna göre birkaç saniye, sonra gönder
      await sock.presenceSubscribe(hedef.jid).catch(() => null);
      await sock.sendPresenceUpdate("composing", hedef.jid).catch(() => null);
      await new Promise((ok) => setTimeout(ok, 3000 + Math.min(6000, sira.metin.length * 40) + Math.random() * 2000));
      await sock.sendPresenceUpdate("paused", hedef.jid).catch(() => null);
    }
    await sock.sendMessage(hedef.jid, { text: sira.metin });
    await gorusmeGonderildi(sira.id, sira.hatirlatma);
    log(`Yazıldı #${sira.id}`);
  } catch (e) {
    const mesaj = e instanceof Error ? e.message : String(e);
    await gorusmeHata(sira.id, mesaj).catch(() => null);
    uyari("Soru gönderilemedi:", mesaj.slice(0, 160));
  }
}

async function baglan(): Promise<void> {
  const { state, saveCreds } = await dosyaOturumu(AUTH_DIR);


  let version: [number, number, number] | undefined;
  try {
    version = (await fetchLatestWaWebVersion()).version;
  } catch {
    version = undefined;
  }

  const sock = makeWASocket({
    auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, sessizLogger()) },
    ...(version ? { version } : {}),
    browser: Browsers.ubuntu("Chrome"),
    logger: sessizLogger(),
    // true iken telefon WhatsApp bildirimlerini susturuyordu
    markOnlineOnConnect: false,
    syncFullHistory: false,
    // 2 saatten eski mesaj zaten işlenmiyor: yalnız "son mesajlar" senkronu
    shouldSyncHistoryMessage: ({ syncType }) =>
      syncType === proto.HistorySync.HistorySyncType.RECENT,
  });

  sock.ev.on("creds.update", saveCreds);
  // GÜVENLİK KİLİDİ (13.12, patron): okuyucu numara HİÇBİR koşulda mesaj göndermez.
  // 03.12'de 4 otomatik mesaj numarayı kapattı. Kod yanlışlıkla çağırsa bile burada durur.
  (sock as { sendMessage: unknown }).sendMessage = async () => {
    uyari("Mesaj gönderimi engellendi (okuyucu numara yazmaz).");
    throw new Error("Okuyucu numaradan mesaj gönderimi kapalı");
  };
  aktifSock = sock;

  // Çevrimdışı kuyruk: WhatsApp birikmiş mesajları 100'erli paketlerle verir ve her paketten
  // sonra "sıradakini ver" ister. Kütüphane yalnız İLK paketi istiyor → her bağlanışta ~100
  // mesaj gelip kalan binlercesi (23.11: 12.781) kuyrukta kalıyor, canlı mesajlar da
  // arkasında sıkışıyordu. Paket bitince (1,5 sn sessizlik) sıradaki istenir.
  let offlineBitti = false;
  let offlineSayac = 0;
  let sonDugum = Date.now();
  let girisTamam = false;
  const offlineDugum = (node: { attrs?: Record<string, string> }) => {
    sonDugum = Date.now();
    if (offlineBitti || !node.attrs?.offline) return;
    offlineSayac += 1;
    if (offlineSayac % 1000 === 0) log(`Bekleyen mesaj kuyruğu: ${offlineSayac} alındı`);
  };
  for (const olay of ["CB:message", "CB:receipt", "CB:notification", "CB:call"]) {
    sock.ws.on(olay, offlineDugum);
  }
  // Hangi paket türü gelirse gelsin: sunucu "kuyruk bitti" diyene kadar, 1,5 sn sessizlikte
  // sıradaki paket istenir (yalnız "offline" işaretli düğüme bağlıyken 23.11 13:34'te yine takıldı).
  const paketZaman = setInterval(() => {
    if (!girisTamam || offlineBitti || Date.now() - sonDugum < 1500) return;
    sonDugum = Date.now();
    sock
      .sendNode({ tag: "ib", attrs: {}, content: [{ tag: "offline_batch", attrs: { count: "100" } }] })
      .catch(() => null);
  }, 1000);
  const paketDur = () => clearInterval(paketZaman);
  sock.ws.on("CB:ib,,offline", () => {
    offlineBitti = true;
    paketDur();
    log(`Bekleyen mesaj kuyruğu bitti (${offlineSayac} alındı) — canlı akış başladı`);
  });
  sock.ev.on("connection.update", (u) => {
    if (u.connection === "open") {
      girisTamam = true;
      sonDugum = Date.now();
    }
    if (u.connection === "close") paketDur();
  });

  let kodIstendi = false;
  let esitlemeZamanlayici: ReturnType<typeof setInterval> | null = null;
  let gorusmeZamanlayici: ReturnType<typeof setInterval> | null = null;
  let kanalZamanlayici: ReturnType<typeof setInterval> | null = null;
  let temizlikZamanlayici: ReturnType<typeof setInterval> | null = null;
  let temizlikIlk: ReturnType<typeof setTimeout> | null = null;
  let bekciZamanlayici: ReturnType<typeof setInterval> | null = null;
  let esitlemeIlk: ReturnType<typeof setTimeout> | null = null;

  sock.ev.on("connection.update", async (u) => {
    // WHATSAPP_TELEFON boşsa QR ile eşleme: QR yük ekranında resim olarak çıkar (WhatsApp Web gibi)
    // QR yalnız ana hatta (ek numaralar telefon numarasıyla eşleşir)
    if (u.qr && QR_MODU && !WA_HAT && !state.creds.registered) {
      await waQrYaz(u.qr);
      if (!kodIstendi) {
        kodIstendi = true;
        eslemeKoduSayisi += 1;
        log("QR hazır — yük ekranında okut.");
        durumAyarla("ESLEME_BEKLIYOR", "QR hazır — yük ekranındaki QR'ı telefondan okut (WhatsApp → Bağlı cihazlar → Cihaz bağla)");
        if (eslemeKoduSayisi === 1) {
          await bildir(`<b>Yük Avcısı — ${hatAdi()} QR hazır</b>
Yük ekranını aç, QR'ı telefondan okut.`).catch(() => null);
        }
      }
    }
    if (u.qr && !QR_MODU && !kodIstendi && !state.creds.registered) {
      kodIstendi = true;
      eslemeKoduSayisi += 1;
      try {
        const kod = await sock.requestPairingCode(TELEFON);
        log(`EŞLEME KODU: ${kod} — WhatsApp > Bağlı cihazlar > Telefon numarasıyla bağla`);
        durumAyarla(
          "ESLEME_BEKLIYOR",
          `Kod: ${kod} — WhatsApp → Bağlı cihazlar → Cihaz bağla → Telefon numarasıyla bağla`
        );
        await bildir(
          `<b>Yük Avcısı — ${hatAdi()} eşleme kodu</b>\n<code>${kod}</code>\n` +
            `WhatsApp → Bağlı cihazlar → Cihaz bağla → "Telefon numarasıyla bağla"`
        );
      } catch (e) {
        uyari("Eşleme kodu alınamadı:", e instanceof Error ? e.message : e);
      }
    }

    if (u.connection === "open") {
      eslemeKoduSayisi = 0;
      kisitBildirildi = false;
      kisitDenemesi = 0;
      ardisikKopma = 0;
      kanalAbone.clear();
      await waQrYaz(null);
      log("Bağlandı.");
      durumAyarla("BAGLI", "Bağlı");
      if (sock.user?.id && (await numaraKaydet(sock.user.id).catch(() => false))) {
        log("Yeni numara: ısınma başladı (6 saat katılım yok, sonra kademeli).");
        await bildir(
          `<b>Yük Avcısı — yeni WhatsApp numarası bağlandı</b>
İlk 6 saat gruplara girmez, sonra günde 3 → 5 → 8 grup, aralıklı. Ban yememek için.`
        ).catch(() => null);
      }
      const duzelen = await yanlisKanalDavetleriniDuzelt().catch(() => 0);
      if (duzelen) log(`Kanal davet düzeltildi: ${duzelen}`);
      uyelikOkundu = false;
      await gruplariEsitle(sock);
      gruplar = await aktifWhatsappGruplari();
      await kanallaraGir(sock);
      void kanallariTara(sock);
      void gorusmeleriYurut(sock);
      if (esitlemeZamanlayici) clearInterval(esitlemeZamanlayici);
      if (gorusmeZamanlayici) clearInterval(gorusmeZamanlayici);
      if (kanalZamanlayici) clearInterval(kanalZamanlayici);
      // Hatlar aynı anda başlatılıyor (auto-deploy): davet/çıkış turları hat başına kaydırılır,
      // böylece iki hat aynı saniyede aynı kararı vermez. Sıralı: önce üyelik listesi, sonra karar.
      const tur = () =>
        void (async () => {
          await gruplariEsitle(sock);
          await davetlereGir(sock);
          await gruplardanCik(sock);
        })().catch((e) => uyari("Grup turu hatası:", e instanceof Error ? e.message.slice(0, 160) : e));
      if (esitlemeIlk) clearTimeout(esitlemeIlk);
      esitlemeIlk = setTimeout(() => {
        esitlemeIlk = null;
        void davetlereGir(sock).catch((e) => uyari("Davet turu hatası:", e instanceof Error ? e.message.slice(0, 160) : e));
        esitlemeZamanlayici = setInterval(tur, GRUP_ESITLEME_MS);
      }, hatKaydirmaMs(WA_HAT));
      // Butonla sorulan hemen gitsin: 20 sn'de bir bak (gönderiler arası en az 1 dk lib'de)
      gorusmeZamanlayici = setInterval(() => void gorusmeleriYurut(sock), yazmaModu() === "buton" ? 20 * 1000 : 60 * 1000);
      kanalZamanlayici = setInterval(() => {
        void kanallaraGir(sock);
        void kanallariTara(sock);
      }, KANAL_TARAMA_MS);
      if (temizlikZamanlayici) clearInterval(temizlikZamanlayici);
      // İlk tur bağlandıktan 10 dk sonra, sonra 3 saatte bir
      if (temizlikIlk) clearTimeout(temizlikIlk);
      temizlikIlk = setTimeout(() => void eskiSohbetleriTemizle(sock), 10 * 60 * 1000);
      temizlikZamanlayici = setInterval(() => void eskiSohbetleriTemizle(sock), TEMIZLIK_MS);
      // Bekçi: yüzlerce gruptan 10 dk hiç mesaj gelmiyorsa WhatsApp canlı akışı kesmiş demektir
      // (22.11'den beri mesajlar yalnız yeniden bağlanınca toplu geliyordu) → bağlantıyı yenile.
      sonGrupMesaji = Date.now();
      if (bekciZamanlayici) clearInterval(bekciZamanlayici);
      bekciZamanlayici = setInterval(() => {
        // Yeni numara (az grup): sessizlik normal; 10 dk'da bir yeniden bağlanmak şüpheli görünür
        if (uyeJidler.size < 10) return;
        const trSaat = new Date(Date.now() + 3 * 60 * 60 * 1000).getUTCHours();
        const sinir = trSaat >= 7 && trSaat < 22 ? SESSIZLIK_MS : 60 * 60 * 1000;
        if (Date.now() - sonGrupMesaji < sinir) return;
        uyari(`Gruplardan ${Math.round((Date.now() - sonGrupMesaji) / 60000)} dk mesaj yok → bağlantı yenileniyor`);
        sonGrupMesaji = Date.now();
        sock.end(new Error("canlı grup akışı durdu"));
      }, 60 * 1000);
    }

    if (u.connection === "close") {
      if (esitlemeIlk) clearTimeout(esitlemeIlk);
      esitlemeIlk = null;
      if (esitlemeZamanlayici) clearInterval(esitlemeZamanlayici);
      if (gorusmeZamanlayici) clearInterval(gorusmeZamanlayici);
      if (kanalZamanlayici) clearInterval(kanalZamanlayici);
      if (temizlikZamanlayici) clearInterval(temizlikZamanlayici);
      if (temizlikIlk) clearTimeout(temizlikIlk);
      if (bekciZamanlayici) clearInterval(bekciZamanlayici);
      const kod = (u.lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)
        ?.output?.statusCode;
      if (kod === DisconnectReason.loggedOut) {
        // Kapanan oturum işe yaramaz; silinip yeni eşleme kodu istenir (kod panelde görünür).
        uyari("Oturum kapatıldı (telefondan çıkış veya engel). Yeni eşleme kodu isteniyor.");
        durumAyarla("OTURUM_KAPANDI", "Oturum kapandı — birazdan yeni eşleme kodu burada çıkar");
        await bildir(
          `<b>Yük Avcısı — ${hatAdi()} oturumu kapandı</b>\nYeni eşleme kodu yük ekranında çıkacak.`
        );
        await rm(AUTH_DIR, { recursive: true, force: true }).catch(() => null);
        setTimeout(() => void baglan(), 10_000);
        return;
      }
      const bekle =
        kod === DisconnectReason.restartRequired
          ? 1000
          : !state.creds.registered && eslemeKoduSayisi >= MAX_ESLEME_KODU
            ? ESLEME_BEKLEME_MS
            : 5000;
      if (bekle > 5000) {
        eslemeKoduSayisi = 0;
        uyari("Eşleme kodları kullanılmadı; 1 saat sonra tekrar denenecek.");
        durumAyarla(
          "ESLEME_BEKLIYOR",
          "Kodun süresi doldu — yük ekranında «Yeni kod al»a bas (yoksa 1 saat içinde yeni kod gelir)"
        );
        // Panelden "Yeni kod al" basılırsa 1 saati bekleme
        const bas = Date.now();
        const yoklama = setInterval(async () => {
          if (Date.now() - bas < bekle && !(await waYeniKodIstendiMi(bas))) return;
          clearInterval(yoklama);
          log("Yeni eşleme kodu isteniyor.");
          void baglan();
        }, 10_000);
        return;
      } else if (kod === 403) {
        // 403 = WhatsApp numarayı geçici kısıtladı ("1 saat bekleyin"). Sık denemek süreyi uzatır.
        // Kısıt süresince sık denemek süreyi uzatabilir: 20 → 40 → 60 → … en çok 2 saat arayla dene
        kisitDenemesi += 1;
        const dk = Math.min(120, 20 * kisitDenemesi);
        uyari(`WhatsApp numarayı kısıtladı (403) → ${dk} dk bekleniyor.`);
        durumAyarla("KOPTU", `WhatsApp numarayı geçici kısıtladı — ${dk} dk sonra yeniden denenecek`);
        if (!kisitBildirildi) {
          kisitBildirildi = true;
          // Kısıt sonrası grup/kanal katılımı 72 saat durur, sonra 4 gün yavaş ısınma
          await kisitKaydet().catch(() => null);
          await bildir(`<b>Yük Avcısı — ${hatAdi()} numarayı geçici kısıtladı</b>\nYeniden deneme aralıklı. Grup katılımı 3 gün durdu.`).catch(() => null);
        }
        setTimeout(() => void baglan(), dk * 60 * 1000);
        return;
      } else {
        if (kod !== DisconnectReason.restartRequired) ardisikKopma += 1;
        const geri = kod === DisconnectReason.restartRequired ? bekle : kopmaBeklemesi(ardisikKopma);
        log(`Bağlantı kapandı (kod=${kod ?? "-"}); ${Math.round(geri / 1000)} sn sonra yeniden bağlanılıyor (art arda ${ardisikKopma}).`);
        if (state.creds.registered && kod !== DisconnectReason.restartRequired) {
          durumAyarla("KOPTU", `Bağlantı koptu (kod=${kod ?? "-"}), yeniden bağlanıyor`);
        }
        setTimeout(() => void baglan(), geri);
        return;
      }
      setTimeout(() => void baglan(), bekle);
    }
  });

  sock.ev.on("messages.upsert", ({ messages }) => {
    // notify = canlı, append = bildirim, prepend = geçmiş senkronu
    void mesajlariIsle(messages);
  });

  // Komisyoncu mesajı attıktan sonra düzenleyip telefon veya şehir eklediğinde messages.update ile de yakala
  sock.ev.on("messages.update", (guncellemeler) => {
    const duzenlenenler: WAMessage[] = [];
    for (const g of guncellemeler) {
      if (g.update?.message && g.key?.remoteJid) {
        duzenlenenler.push({
          key: g.key,
          message: g.update.message,
          messageTimestamp: g.update.messageTimestamp ?? Math.floor(Date.now() / 1000),
        } as WAMessage);
      }
    }
    if (duzenlenenler.length > 0) void mesajlariIsle(duzenlenenler);
  });

  const sohbetKanallari = (chats: { id?: string | null; name?: string | null }[]) => {
    for (const c of chats) {
      if (!kanalJidMi(c.id)) continue;
      void kanalKaydet(c.id, c.name).catch((e) => uyari("Kanal kaydedilemedi:", e instanceof Error ? ilkSatir(e.message) : e));
    }
  };
  sock.ev.on("chats.upsert", sohbetKanallari);
  sock.ev.on("chats.update", sohbetKanallari);
  sock.ev.on("messaging-history.set", ({ chats, messages }) => {
    sohbetKanallari(chats);
    if (messages.length) void mesajlariIsle(messages);
  });

  sock.ev.on("groups.upsert", () => void gruplariEsitle(sock));
}

async function main() {
  log(`Başlıyor. Oturum klasörü: ${AUTH_DIR}`);
  setInterval(() => {
    log(`Saatlik: alınan=${alinan} kuyruğa=${kuyruga} takipte=${gruplar.size} foto: denenen=${fotoIstat.denenen} okunan=${fotoIstat.okunan} hata=${fotoIstat.hata} (bugün ${fotoSayac().adet})`);
    fotoIstat.denenen = 0;
    fotoIstat.okunan = 0;
    fotoIstat.hata = 0;
    alinan = 0;
    kuyruga = 0;
  }, 60 * 60 * 1000);
  setInterval(() => void nabizYaz(NABIZ_AD, durum, durumNot), 60 * 1000);
  setInterval(() => {
    log(`Grup akışı (10 dk): gelen=${akis.grup} çözülemedi=${akis.cozulemedi} kurtarılan=${akis.kurtarilan} lidTel=${akis.lidTel} metinsiz=${akis.metinsiz} ses=${sesIstat.okunan}/${sesIstat.denenen} ${[...akis.nedenler].map(([k, v]) => `${k}:${v}`).join(",")}`);
    akis.grup = 0;
    akis.cozulemedi = 0;
    akis.kurtarilan = 0;
    akis.lidTel = 0;
    for (const [k, v] of cozulemeyenler) if (Date.now() - v > 30 * 60_000) cozulemeyenler.delete(k);
    akis.metinsiz = 0;
    akis.nedenler.clear();
  }, 10 * 60 * 1000);
  await noktalariYukle(TEMIZLIK_DOSYA);
  setInterval(() => void noktalariKaydet(TEMIZLIK_DOSYA), 10 * 60 * 1000);
  const cik = () => void noktalariKaydet(TEMIZLIK_DOSYA).finally(() => process.exit(0));
  process.on("SIGTERM", cik);
  process.on("SIGINT", cik);
  // Soket açılır açılmaz akan çevrimdışı (offline batch) mesajlar boşa düşmesin diye grup haritasını peşin yükle
  gruplar = await aktifWhatsappGruplari().catch(() => new Map());
  await baglan();
}

// Veritabanı birkaç saniye erişilemezse (Supabase kesintisi) arka plandaki tek bir
// kayıt hatası tüm okuyucuyu düşürmesin: yazılıp geçilir, bağlantı açık kalır.
function ilkSatir(m: string): string {
  return m.split(/\r?\n/).find((x) => x.trim()) ?? m;
}

process.on("unhandledRejection", (e) => {
  uyari("Yakalanmayan hata (devam ediliyor):", e instanceof Error ? ilkSatir(e.message) : e);
});

void main().catch((e) => {
  uyari("Ölümcül hata:", e instanceof Error ? e.message : e);
  process.exit(1);
});
