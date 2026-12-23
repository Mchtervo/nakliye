/**
 * Sürekli GramJS okuyucu — olay tabanlı (NewMessage) + 2 dk'da bir yoklama.
 * GramJS kaçan güncellemeleri (getChannelDifference) geri çekmiyor; büyük
 * süpergruplarda canlı olay hiç gelmeyebiliyor → yoklama boşluğu kapatır.
 * Ön filtre / satır hash: mesajlariKuyrugaAl (OpenAI çağırmaz).
 *
 * Çalıştırma (VPS):
 *   npm run telegram:daemon
 * systemd: deploy/yukavci-telegram.service
 */
import { TelegramClient, utils, Api, errors } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import { NewMessage, Raw, type NewMessageEvent } from "telegram/events/index.js";
import { prisma } from "@/lib/prisma";
import { AYAR_ANAHTARLARI, ayarOku } from "@/lib/ayarlar";
import { telegramGonder } from "@/lib/bildirim/telegram";
import { illeriBul } from "@/lib/iller";
import { nabizYaz } from "@/lib/kaynaklar/daemonNabiz";
import { FOTO_MAX_BAYT, fotoMetni, fotoOkunabilir } from "@/lib/kaynaklar/fotoOku";
import { entityUrlleriEkle } from "@/lib/kaynaklar/linkHasat";
import { cepTelefonlariCikar, rotaSatirSayisi } from "@/lib/kaynaklar/onFiltre";
import {
  ILK_OKUMA_ADEDI,
  TELEGRAM_UYE,
  mesajlariKuyrugaAl,
} from "@/lib/kaynaklar/telegramUye";

const SAGLIK_ESIK_MS = 30 * 60 * 1000;
const SAGLIK_KONTROL_MS = 60 * 1000;
const KAYNAK_YENILE_MS = 5 * 60 * 1000;
const UYARI_SOGUK_MS = 30 * 60 * 1000;
/** Uyarı kanalı 403 (bot engellendi) verince yeniden deneme aralığı. */
const UYARI_KANALI_OLU_SOGUK_MS = 6 * 60 * 60 * 1000;
/** Art arda bu kadar getMe hatası → uyarı. */
const HEARTBEAT_HATA_ESIK = 3;
/** Bağlantı bu süreden uzun kopuksa → uyarı. */
const KOPUK_ESIK_MS = 5 * 60 * 1000;

type Kaynak = {
  id: number;
  chatId: string;
  kullaniciAdi: string | null;
  sonMesajId: number | null;
  ad: string;
};

/** Son başarılı okuma: canlı olay, açılış toplaması ya da başarılı yoklama turu. */
let sonAktivite = Date.now();
let sonUyari = 0;
/** Uyarı kanalı kalıcı hata verdiyse (403 bot engelli) metni; panele nabız notuyla yazılır. */
let uyariKanaliHata: string | null = null;
let istemci: TelegramClient | null = null;
/** peerId string → kaynak */
const kaynaklar = new Map<string, Kaynak>();

function log(...args: unknown[]) {
  const ts = new Date().toISOString();
  console.log(`[telegram-daemon ${ts}]`, ...args);
}

function uyari(...args: unknown[]) {
  const ts = new Date().toISOString();
  console.warn(`[telegram-daemon ${ts}]`, ...args);
}

function ortamKontrol() {
  const apiId = Number(process.env.TELEGRAM_API_ID);
  const apiHash = process.env.TELEGRAM_API_HASH || "";
  const oturum = process.env.TELEGRAM_SESSION || "";
  if (!Number.isInteger(apiId) || apiId <= 0 || !apiHash) {
    throw new Error("TELEGRAM_API_ID / TELEGRAM_API_HASH eksik (.env)");
  }
  if (!oturum.trim()) {
    throw new Error(
      "TELEGRAM_SESSION boş. Önce: npm run telegram:oturum — çıktıyı .env'e yaz."
    );
  }
  if ((process.env.AI_KAPALI || "").trim().toLowerCase() !== "true") {
    uyari("AI_KAPALI true değil — daemon yine OpenAI çağırmaz; kuyruk yazar.");
  }
  return { apiId, apiHash, oturum };
}

function aktivite() {
  sonAktivite = Date.now();
}

const tgOkunanFotolar = new Map<string, string | null>();

function gonderenUserIdBul(msg: {
  fromId?: unknown;
  senderId?: unknown;
}): string | null {
  try {
    const raw = msg.fromId || msg.senderId;
    if (!raw) return null;
    if (typeof raw === "object" && raw !== null) {
      if ("userId" in raw) {
        return String((raw as { userId: unknown }).userId);
      }
      // Kanal / grup adına atılan anonim mesajların negatif peerId'sini kişi userId diye kaydetme!
      if ("channelId" in raw || "chatId" in raw) {
        return null;
      }
    }
    const idStr = String(
      utils.getPeerId(raw as Parameters<typeof utils.getPeerId>[0])
    );
    return idStr.startsWith("-") ? null : idStr;
  } catch {
    return null;
  }
}

/** Satır içi butonlar (wa.me/905..., tel:...) ve gizli entity URL'lerini metne ekler. */
function butonVeLinkleriEkle(ham: string, msg: Api.Message): string {
  let metin = entityUrlleriEkle(ham, (msg.entities as unknown[]) ?? null);
  const ekler: string[] = [];
  const markup = msg.replyMarkup;
  if (markup && "rows" in markup && Array.isArray(markup.rows)) {
    for (const row of markup.rows) {
      if (!row || !("buttons" in row) || !Array.isArray(row.buttons)) continue;
      for (const btn of row.buttons) {
        const b = btn as { text?: string; url?: string };
        if (typeof b.url === "string" && b.url.trim() && !metin.includes(b.url.trim())) {
          ekler.push(b.url.trim());
        }
        if (typeof b.text === "string" && cepTelefonlariCikar(b.text).length > 0 && !metin.includes(b.text.trim())) {
          ekler.push(b.text.trim());
        }
      }
    }
  }
  if (ekler.length > 0) {
    metin = metin ? `${metin}\n${ekler.join("\n")}` : ekler.join("\n");
  }
  return metin.trim();
}

function gorselMedyaVarMi(msg: Api.Message): boolean {
  if (msg.photo) return true;
  if (msg.document && msg.document instanceof Api.Document) {
    const mime = String(msg.document.mimeType || "");
    const boyut = Number(msg.document.size || 0);
    return /^image\/(jpeg|jpg|png|webp)/i.test(mime) && boyut > 0 && boyut <= FOTO_MAX_BAYT;
  }
  return false;
}

const sonTgGonderenTel = new Map<string, { tel: string; ms: number }>();

/**
 * Telegram mesajının metnini, buton/entity linklerini, varsa yanıtlanan (replyTo) mesajı,
 * fotoğraf OCR tablosunu, çoklu fotoğraf albümü telefon mirasını ve yazar/kanal telefonunu birleştirir.
 */
async function zenginTelegramMetni(
  client: TelegramClient | null,
  msg: Api.Message,
  kaynakAd: string,
  ocrIzin = true,
  alintiDerinlik = 0
): Promise<string | null> {
  const ham = typeof msg.message === "string" ? msg.message.trim() : "";
  let metin = butonVeLinkleriEkle(ham, msg);
  const peerAnahtar = String(msg.peerId ? utils.getPeerId(msg.peerId) : "");
  const gonderenUid = gonderenUserIdBul(msg) || String(msg.groupedId || "");
  const mirasAnahtar = `${peerAnahtar}:${gonderenUid}`;

  if (
    ocrIzin &&
    client &&
    gorselMedyaVarMi(msg) &&
    fotoOkunabilir() &&
    (!metin ||
      rotaSatirSayisi(metin) < 4 ||
      new Set(illeriBul(metin)).size < 2 ||
      cepTelefonlariCikar(metin).length === 0)
  ) {
    const anahtar = `${peerAnahtar}:${msg.id}`;
    let ocrYazi = tgOkunanFotolar.get(anahtar);
    if (ocrYazi === undefined) {
      try {
        const veri = await client.downloadMedia(msg, {});
        if (Buffer.isBuffer(veri) && veri.byteLength > 500 && veri.byteLength <= FOTO_MAX_BAYT) {
          const mime =
            msg.document instanceof Api.Document && msg.document.mimeType
              ? msg.document.mimeType
              : "image/jpeg";
          const okunan = await fotoMetni(veri, mime);
          ocrYazi = okunan ?? null;
          if (tgOkunanFotolar.size > 1500) tgOkunanFotolar.clear();
          tgOkunanFotolar.set(anahtar, ocrYazi);
        } else {
          ocrYazi = null;
        }
      } catch {
        ocrYazi = null;
      }
    }
    if (ocrYazi) {
      metin = metin ? `${metin}\n${ocrYazi}` : ocrYazi;
    }
  }

  // Komisyoncu önceki ilanına/fotoğrafına "Günceldir / 0532..." diye yanıt (reply) attıysa üst mesajla birleştir
  if (
    alintiDerinlik === 0 &&
    client &&
    msg.replyTo &&
    (!metin || metin.length < 180 || illeriBul(metin).length === 0 || cepTelefonlariCikar(metin).length === 0)
  ) {
    const quoteText = (msg.replyTo as { quoteText?: string }).quoteText?.trim() || "";
    if (quoteText && quoteText.length >= 10) {
      metin = metin ? `${quoteText}\n${metin}` : quoteText;
    } else {
      try {
        const ust = await msg.getReplyMessage();
        if (ust instanceof Api.Message) {
          const ustUid = gonderenUserIdBul(ust);
          const ayniGonderen = !gonderenUid || !ustUid || gonderenUid === ustUid;
          if (ayniGonderen || cepTelefonlariCikar(metin).length > 0) {
            const ustMetin = await zenginTelegramMetni(client, ust, kaynakAd, false, 1);
            if (ustMetin) metin = metin ? `${ustMetin}\n${metin}` : ustMetin;
          }
        }
      } catch {
        /* üst mesaj silinmiş olabilir */
      }
    }
  }

  if (!metin) return null;

  const acikTeller = cepTelefonlariCikar(metin);
  if (acikTeller.length > 0 && gonderenUid) {
    if (sonTgGonderenTel.size > 1500) {
      for (const [k, v] of sonTgGonderenTel) if (Date.now() - v.ms > 120_000) sonTgGonderenTel.delete(k);
    }
    sonTgGonderenTel.set(mirasAnahtar, { tel: acikTeller[0], ms: Date.now() });
  }

  if (acikTeller.length === 0) {
    const miras = gonderenUid ? sonTgGonderenTel.get(mirasAnahtar) : undefined;
    if (miras && Date.now() - miras.ms <= 120_000) {
      metin = `${metin}\nPaylasan: ${miras.tel}`;
    } else {
      let sender = (msg as { _sender?: { phone?: string; firstName?: string; lastName?: string } })._sender;
      if (!sender && client) {
        sender = (await msg.getSender().catch(() => undefined)) as typeof sender;
      }
      const fwdChatTitle = (msg as { _forward?: { chat?: { title?: string } } })._forward?.chat?.title || "";
      const adayMetin = [
        msg.postAuthor || "",
        msg.fwdFrom?.fromName || "",
        msg.fwdFrom?.postAuthor || "",
        fwdChatTitle,
        sender?.phone ? `+${sender.phone.replace(/\D/g, "")}` : "",
        sender?.firstName || "",
        sender?.lastName || "",
        kaynakAd,
      ]
        .filter(Boolean)
        .join(" ");
      const yedekTel = cepTelefonlariCikar(adayMetin)[0] || null;
      if (yedekTel) {
        metin = `${metin}\nPaylasan: ${yedekTel}`;
      }
    }
  }

  return metin.trim() || null;
}

async function kaynaklariYukle(): Promise<number> {
  const satirlar = await prisma.ilanKaynagi.findMany({
    where: { tur: TELEGRAM_UYE, aktif: true, durum: "AKTIF" },
    select: {
      id: true,
      hedef: true,
      kullaniciAdi: true,
      sonMesajId: true,
      ad: true,
    },
  });
  kaynaklar.clear();
  for (const s of satirlar) {
    const k: Kaynak = {
      id: s.id,
      chatId: String(s.hedef),
      kullaniciAdi: s.kullaniciAdi,
      sonMesajId: s.sonMesajId,
      ad: s.ad || `grup#${s.id}`,
    };
    kaynaklar.set(k.chatId, k);
  }
  return kaynaklar.size;
}

async function saglikUyarisiGonder(sebep: string) {
  const simdi = Date.now();
  if (simdi - sonUyari < UYARI_SOGUK_MS) return;
  sonUyari = simdi;

  const chatId = await ayarOku(AYAR_ANAHTARLARI.telegramChatId);
  const metin =
    `<b>Yük Avcısı — Telegram okuyucu uyarısı</b>\n` +
    `${sebep}\n` +
    `Son aktivite: ${new Date(sonAktivite).toISOString()}\n` +
    `Takipteki grup: ${kaynaklar.size}`;

  if (!chatId) {
    uyari("Sağlık uyarısı (telegram_chat_id yok):", sebep);
    return;
  }
  const sonuc = await telegramGonder(chatId, metin);
  if (!sonuc.basarili) {
    uyari("Sağlık uyarısı gönderilemedi:", sonuc.hata);
    if (/\b403\b|blocked|forbidden/i.test(String(sonuc.hata || ""))) {
      // Bot engelli: her 30 dk log seli olmasın; 6 saatte bir dene, panele kalıcı not düş.
      uyariKanaliHata = `Uyarı kanalı ölü (403): ${String(sonuc.hata).slice(0, 120)}`;
      sonUyari = simdi - UYARI_SOGUK_MS + UYARI_KANALI_OLU_SOGUK_MS;
    }
  } else {
    uyariKanaliHata = null;
    log("Sağlık uyarısı gönderildi.");
  }
}

/** Sohbet listesi bağlantı başına bir kez okunur (grup adresleri oturum belleğine girer). */
const sohbetlerOkundu = new WeakMap<TelegramClient, Promise<unknown>>();

/** Önce numara: kullanıcı adıyla sormak (ResolveUsername) çok sınırlı, her açılışta 47 sorgu FloodWait'e düşürüyordu. */
async function entityBul(client: TelegramClient, k: Kaynak) {
  let okuma = sohbetlerOkundu.get(client);
  if (!okuma) {
    okuma = client.getDialogs({ limit: 500 }).catch(() => sohbetlerOkundu.delete(client));
    sohbetlerOkundu.set(client, okuma);
  }
  await okuma;
  try {
    return await client.getEntity(k.chatId);
  } catch {
    /* kullanıcı adını dene */
  }
  if (!k.kullaniciAdi) return null;
  try {
    return await client.getEntity(k.kullaniciAdi);
  } catch {
    return null;
  }
}

type Varlik = Awaited<ReturnType<TelegramClient["getEntity"]>>;

/** Başarılı getEntity sonuçları (kaynak id → varlık). Her yoklamada getEntity çağrılmasın. */
const varlikOnbellek = new Map<number, Varlik>();
/** Bulunamayan grup: bu süre boyunca yeniden aranmaz. */
const varlikYok = new Map<number, number>();
const VARLIK_YOK_BEKLE_MS = 30 * 60 * 1000;

async function varlikGetir(client: TelegramClient, k: Kaynak): Promise<Varlik | null> {
  const onbellek = varlikOnbellek.get(k.id);
  if (onbellek) return onbellek;
  const yokMs = varlikYok.get(k.id);
  if (yokMs && Date.now() - yokMs < VARLIK_YOK_BEKLE_MS) return null;
  const v = await entityBul(client, k);
  if (v) {
    varlikOnbellek.set(k.id, v);
    varlikYok.delete(k.id);
  } else {
    varlikYok.set(k.id, Date.now());
  }
  return v;
}

/**
 * Mesaj sahiplenme: canlı olay ile yoklama aynı mesajı aynı anda işlemesin
 * (OCR / link hasadı iki kez çalışmasın). Kontrol+ekleme senkron → atomik.
 */
const islenenMesajlar = new Map<string, number>();
const ISLENEN_MAX = 50_000;

function mesajSahiplen(kaynakId: number, mesajId: number): boolean {
  const anahtar = `${kaynakId}:${mesajId}`;
  if (islenenMesajlar.has(anahtar)) return false;
  islenenMesajlar.set(anahtar, Date.now());
  if (islenenMesajlar.size > ISLENEN_MAX) {
    // Map ekleme sırasını korur: en eski %10'u at
    let sil = Math.floor(ISLENEN_MAX / 10);
    for (const a of islenenMesajlar.keys()) {
      islenenMesajlar.delete(a);
      if (--sil <= 0) break;
    }
  }
  return true;
}

/** Grup başına tek iş (açılış toplaması / yoklama / ilk okuma çakışmasın). */
const mesgulGruplar = new Set<number>();
/** Yoklama imleci: canlı olayın ilerlettiği sonMesajId'den bağımsız, boşlukları maskelemez. */
const yoklamaImleci = new Map<number, number>();

const YOKLAMA_ARA_MS = 5 * 60 * 1000; // grup sayısı arttıkça hesabı yormasın (14.12)
const YOKLAMA_MAX_SAYFA = 5;
const ACILIS_MAX_SAYFA = 40; // güvenlik: ~4000 mesaj
const SAYFA = 100;
/** İmleçten sonraki ilk mesaj bundan eskiyse yığın çekilmez, yalnız son N mesaj okunur. */
const BAYAT_SINIR_SN = 24 * 3600;
/** Yoklamada bulunup canlı olayda görülmemiş, bundan eski mesaj = kaçak. */
const KACAK_GECIKME_SN = 30;

type YoklamaSonuc = {
  mesaj: number;
  kuyruk: number;
  kacak: number;
  ilkOkuma: boolean;
  bayat: boolean;
};

/** Mesaj listesini sahiplenip zenginleştirir, hasat eder, kuyruğa alır. */
async function mesajlariIsle(
  client: TelegramClient,
  k: Kaynak,
  ham: Api.Message[],
  secenek: { ocrLimit: number; sadeceTazeOcr: boolean; kacakSay: boolean; etiket: string },
  sonMesajId: number | null
): Promise<{ mesaj: number; kuyruk: number; kacak: number }> {
  const metinler: {
    mesajId: number;
    metin: string;
    zaman: Date | null;
    entities: unknown[] | null;
    gonderenUserId: string | null;
  }[] = [];
  let ocrSayac = 0;
  let kacak = 0;
  const simdiSn = Math.floor(Date.now() / 1000);
  for (const m of ham) {
    if (!mesajSahiplen(k.id, m.id)) continue;
    if (secenek.kacakSay && m.date && simdiSn - m.date >= KACAK_GECIKME_SN) kacak += 1;
    const tazeMi = !m.date || simdiSn - m.date <= 4 * 3600;
    const oncekiOcrBoyut = tgOkunanFotolar.size;
    const zMetin = await zenginTelegramMetni(
      client,
      m,
      k.ad,
      (!secenek.sadeceTazeOcr || tazeMi) && ocrSayac < secenek.ocrLimit
    );
    if (tgOkunanFotolar.size > oncekiOcrBoyut) ocrSayac += 1;
    if (!zMetin) continue;
    metinler.push({
      mesajId: m.id,
      metin: zMetin,
      zaman: m.date ? new Date(m.date * 1000) : null,
      entities: (m.entities as unknown[]) ?? null,
      gonderenUserId: gonderenUserIdBul(m),
    });
  }

  try {
    const { mesajdanHasatEt } = await import("@/lib/kaynaklar/linkHasat");
    let hasatYeni = 0;
    for (const m of metinler) {
      const h = await mesajdanHasatEt(m.metin, { id: k.id, ad: k.ad }, m.entities, istemci);
      hasatYeni += h.yeni;
      if (h.kisiBot > 0 || h.cozulemedi > 0) {
        log(
          `${secenek.etiket} hasat filtre #${k.id}: grup=${h.grup} kisiBot=${h.kisiBot} cozulemedi=${h.cozulemedi}`
        );
      }
    }
    if (hasatYeni > 0) log(`${secenek.etiket} hasat #${k.id}: +${hasatYeni}`);
  } catch (e) {
    uyari(`${secenek.etiket} hasat`, e instanceof Error ? e.message : e);
  }

  const rapor = await mesajlariKuyrugaAl([
    {
      id: k.id,
      sonMesajId,
      mesajlar: metinler.map(({ mesajId, metin, gonderenUserId, zaman }) => ({
        mesajId,
        metin,
        gonderenUserId,
        zaman,
      })),
    },
  ]);
  return { mesaj: metinler.length, kuyruk: rapor.kuyruga, kacak };
}

/** İlk okuma: en son ILK_OKUMA_ADEDI mesaj (yeniden eskiye). */
async function ilkOku(
  client: TelegramClient,
  k: Kaynak,
  varlik: Varlik,
  ocrLimit: number,
  etiket: string
): Promise<YoklamaSonuc> {
  const mesajlar = await client.getMessages(varlik, { limit: ILK_OKUMA_ADEDI });
  const ham = mesajlar.filter((m) => m instanceof Api.Message) as Api.Message[];
  const enBuyuk = mesajlar.reduce((s, m) => (m.id > s ? m.id : s), 0);
  const r = await mesajlariIsle(
    client,
    k,
    ham,
    { ocrLimit, sadeceTazeOcr: false, kacakSay: false, etiket },
    enBuyuk > 0 ? enBuyuk : k.sonMesajId
  );
  if (enBuyuk > 0) {
    k.sonMesajId = Math.max(k.sonMesajId ?? 0, enBuyuk);
    yoklamaImleci.set(k.id, Math.max(yoklamaImleci.get(k.id) ?? 0, enBuyuk));
  }
  return { ...r, ilkOkuma: true, bayat: false };
}

/**
 * Bir grubu yoklar: imleçten (minId) itibaren eskiden yeniye sayfalar.
 * İmleç yoksa ilk okuma; imleçten sonraki ilk mesaj 24 saatten eskiyse
 * (uzun kesinti / yeniden katılınan eski grup) yığın çekilmez, yalnız son N mesaj okunur.
 * Çift işleme: mesajSahiplen + mesajlariKuyrugaAl (kaynakId, mesajId) dedup.
 */
async function grupYokla(
  client: TelegramClient,
  k: Kaynak,
  secenek: { maxSayfa: number; kacakSay: boolean; hataYaz: boolean; etiket: string }
): Promise<YoklamaSonuc | null> {
  if (mesgulGruplar.has(k.id)) return null;
  mesgulGruplar.add(k.id);
  try {
    const varlik = secenek.hataYaz ? await entityBul(client, k) : await varlikGetir(client, k);
    if (!varlik) {
      if (secenek.hataYaz) {
        await mesajlariKuyrugaAl([
          {
            id: k.id,
            sonMesajId: k.sonMesajId,
            mesajlar: [],
            hata: "Could not find the input entity (dialogda yok)",
          },
        ]);
      }
      return null;
    }
    if (varlik instanceof Api.Channel && varlik.left === true) {
      varlikOnbellek.delete(k.id);
      if (secenek.hataYaz) {
        await mesajlariKuyrugaAl([
          { id: k.id, sonMesajId: k.sonMesajId, mesajlar: [], hata: "Gruptan ayrılmış (left=true)" },
        ]);
      }
      return null;
    }
    varlikOnbellek.set(k.id, varlik);

    let cursor = yoklamaImleci.get(k.id) ?? k.sonMesajId ?? 0;
    if (!cursor) {
      return await ilkOku(client, k, varlik, 3, secenek.etiket);
    }

    let toplamMesaj = 0;
    let toplamKuyruk = 0;
    let toplamKacak = 0;
    for (let sayfa = 0; sayfa < secenek.maxSayfa; sayfa++) {
      const mesajlar = await client.getMessages(varlik, {
        limit: SAYFA,
        minId: cursor,
        reverse: true,
      });
      if (mesajlar.length === 0) break;

      if (sayfa === 0) {
        const enEskiSn = mesajlar.reduce(
          (s, m) => (m.date && m.date < s ? m.date : s),
          Number.MAX_SAFE_INTEGER
        );
        if (Math.floor(Date.now() / 1000) - enEskiSn > BAYAT_SINIR_SN) {
          log(
            `${secenek.etiket} #${k.id}: imleç ${cursor} sonrası bayat (24 saatten eski) — yalnız son ${ILK_OKUMA_ADEDI} mesaj`
          );
          const r = await ilkOku(client, k, varlik, 3, secenek.etiket);
          return { ...r, bayat: true };
        }
      }

      const ham = mesajlar.filter((m) => m instanceof Api.Message) as Api.Message[];
      const enBuyuk = mesajlar.reduce((s, m) => (m.id > s ? m.id : s), 0);
      const r = await mesajlariIsle(
        client,
        k,
        ham,
        { ocrLimit: 6, sadeceTazeOcr: true, kacakSay: secenek.kacakSay, etiket: secenek.etiket },
        enBuyuk > 0 ? enBuyuk : cursor
      );
      toplamMesaj += r.mesaj;
      toplamKuyruk += r.kuyruk;
      toplamKacak += r.kacak;
      if (enBuyuk > 0) {
        cursor = enBuyuk;
        yoklamaImleci.set(k.id, enBuyuk);
        k.sonMesajId = Math.max(k.sonMesajId ?? 0, enBuyuk);
      }
      if (mesajlar.length < SAYFA) break;
    }
    yoklamaImleci.set(k.id, cursor);
    return { mesaj: toplamMesaj, kuyruk: toplamKuyruk, kacak: toplamKacak, ilkOkuma: false, bayat: false };
  } catch (e) {
    varlikOnbellek.delete(k.id);
    throw e;
  } finally {
    mesgulGruplar.delete(k.id);
  }
}

/** Açılışta sonMesajId'den bu yana kaçan mesajları çeker (en çok 40 sayfa). */
async function kacanlariYakala(client: TelegramClient) {
  log(`Catch-up başlıyor (${kaynaklar.size} grup)...`);
  for (const k of kaynaklar.values()) {
    try {
      const r = await grupYokla(client, k, {
        maxSayfa: ACILIS_MAX_SAYFA,
        kacakSay: false,
        hataYaz: true,
        etiket: "catch-up",
      });
      if (r && r.mesaj === 0 && !r.ilkOkuma) {
        // Sessiz grup: yeni mesaj yoksa bile sonTarama tazele (budama/teşhis)
        await mesajlariKuyrugaAl([{ id: k.id, sonMesajId: k.sonMesajId, mesajlar: [] }]);
      }
      if (r && r.mesaj > 0) {
        log(`catch-up #${k.id}: ${r.mesaj} mesaj, kuyruk +${r.kuyruk}${r.ilkOkuma ? " (ilk okuma)" : ""}`);
      }
    } catch (e) {
      uyari("catch-up hata", k.chatId, e instanceof Error ? e.message : e);
    }
  }
  aktivite();
  log("Catch-up bitti.");
}

/** Yoklama turu istatistikleri (sağlık / nabız). */
let sonYoklamaOzet = "";
let kacakToplam = 0;

/**
 * Periyodik yoklama: GramJS kaçan güncellemeleri (getChannelDifference) geri çekmiyor;
 * büyük süpergruplarda canlı olay hiç gelmeyebiliyor. Tüm AKTİF grupları sırayla yoklar.
 * Dönüş: tur başarılı mı (en az bir grup okundu ya da grup yok).
 */
async function yoklamaTuru(client: TelegramClient): Promise<boolean> {
  let basarili = 0;
  let hatali = 0;
  let kacak = 0;
  let kuyruk = 0;
  for (const k of [...kaynaklar.values()]) {
    if (!client.connected) break;
    try {
      const r = await grupYokla(client, k, {
        maxSayfa: YOKLAMA_MAX_SAYFA,
        kacakSay: true,
        hataYaz: false,
        etiket: "yoklama",
      });
      if (!r) continue;
      basarili += 1;
      kacak += r.kacak;
      kuyruk += r.kuyruk;
      if (r.mesaj > 0) {
        log(
          `yoklama #${k.id}: ${r.mesaj} mesaj (kaçak ${r.kacak}), kuyruk +${r.kuyruk}${r.ilkOkuma ? " (ilk okuma)" : ""}`
        );
      }
    } catch (e) {
      hatali += 1;
      uyari("yoklama hata", `#${k.id}`, e instanceof Error ? e.message : e);
    }
  }
  kacakToplam += kacak;
  sonYoklamaOzet = `yoklama ${basarili}/${kaynaklar.size} ok${hatali ? `, ${hatali} hata` : ""}, kaçak ${kacak}`;
  if (kacak > 0) log(`Yoklama turu: canlı akışta görülmeyen ${kacak} mesaj yakalandı (kuyruk +${kuyruk}).`);
  return basarili > 0 || (kaynaklar.size === 0 && client.connected);
}

async function mesajiIsle(event: NewMessageEvent) {
  aktivite();
  const msg = event.message;
  if (!msg) return;

  const hamDuz = typeof msg.message === "string" ? msg.message.trim() : "";
  const fromUser = gonderenUserIdBul(msg);

  // Özel sohbet cevabı (gönderdiğimiz DM'e yanıt) — yalnız birebir sohbet.
  // Takip edilmeyen grup/kanal mesajı (PASIF ama üye olunan grup) DM cevabı sayılmasın.
  try {
    if (msg.peerId instanceof Api.PeerUser && fromUser && hamDuz) {
      const { tdmCevapIsle } = await import("@/lib/kaynaklar/telegramDm");
      const r = await tdmCevapIsle(fromUser, hamDuz);
      if (r.islendi) {
        log(`tdm cevap user=${fromUser}`);
        return;
      }
    }
  } catch {
    /* peer parse */
  }

  let peerId: string;
  try {
    peerId = utils.getPeerId(msg.peerId);
  } catch {
    return;
  }

  const k = kaynaklar.get(String(peerId));
  if (!k) return;
  // Yoklama bu mesajı zaten aldıysa (ya da şu an işliyorsa) tekrar işleme
  if (!mesajSahiplen(k.id, msg.id)) return;

  const metin = await zenginTelegramMetni(istemci, msg, k.ad, true);
  if (!metin) return;

  const mesajId = msg.id;
  log(`olay grup=#${k.id} "${k.ad}" msg=${mesajId} from=${fromUser || "?"} len=${metin.length}`);

  // Link hasadı — filtre öncesi; elenen mesajdaki davet de değerli.
  try {
    const { mesajdanHasatEt } = await import("@/lib/kaynaklar/linkHasat");
    const h = await mesajdanHasatEt(
      metin,
      { id: k.id, ad: k.ad },
      msg.entities ?? null,
      istemci
    );
    if (h.yeni > 0) {
      log(
        `hasat +${h.yeni} grup (mevcut=${h.mevcut} kisiBot=${h.kisiBot} cozulemedi=${h.cozulemedi})`
      );
    } else if (h.kisiBot > 0 || h.bulunan > 0) {
      log(
        `hasat yok yeni: bulunan=${h.bulunan} kisiBot=${h.kisiBot} mevcut=${h.mevcut} cozulemedi=${h.cozulemedi}`
      );
    }
  } catch (e) {
    uyari("hasat hata", e instanceof Error ? e.message : e);
  }

  try {
    const rapor = await mesajlariKuyrugaAl([
      {
        id: k.id,
        sonMesajId: mesajId,
        mesajlar: [
          {
            mesajId,
            metin,
            gonderenUserId: fromUser,
            zaman: msg.date ? new Date(msg.date * 1000) : new Date(),
          },
        ],
      },
    ]);
    k.sonMesajId = Math.max(k.sonMesajId ?? 0, mesajId);
    if (rapor.kuyruga > 0) {
      log(`kuyruk +${rapor.kuyruga} (elenen: ${JSON.stringify(rapor.elenen)})`);
    } else if (Object.keys(rapor.elenen).length > 0) {
      log(`elenen (kuyruk yok): ${JSON.stringify(rapor.elenen)}`);
    }
  } catch (e) {
    uyari("kuyruk hata", e instanceof Error ? e.message : e);
  }
}

/** Onaylı DM kuyruğu — otomatik değil, kullanıcı [Gönder] bastıktan sonra. */
async function tdmKuyrukIsle(client: TelegramClient) {
  const {
    tdmKuyruktanAl,
    tdmGonderildiIsaretle,
    tdmHataIsaretle,
  } = await import("@/lib/kaynaklar/telegramDm");

  const aday = await tdmKuyruktanAl();
  if (!aday) return;

  try {
    const entity = await client.getInputEntity(aday.hedefUserId);
    const sent = await client.sendMessage(entity, { message: aday.metin });
    const outId =
      sent && typeof sent === "object" && "id" in sent
        ? Number((sent as { id: number }).id)
        : null;
    await tdmGonderildiIsaretle(aday.id, Number.isFinite(outId) ? outId : null);
    log(`tdm gönderildi dm=#${aday.id} → user=${aday.hedefUserId}`);
  } catch (e) {
    const mesaj = e instanceof Error ? e.message : String(e);
    if (e instanceof errors.FloodWaitError) {
      const kilit = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const { ayarYaz } = await import("@/lib/ayarlar");
      await ayarYaz(AYAR_ANAHTARLARI.telegramFloodBitis, kilit.toISOString());
      await tdmHataIsaretle(aday.id, `FloodWait ${e.seconds}s`);
      const { tdmFloodBildir } = await import("@/lib/kaynaklar/telegramDm");
      await tdmFloodBildir(e.seconds).catch(() => null);
      uyari(`tdm FloodWait ${e.seconds}s → 24s kilit`);
      return;
    }
    await tdmHataIsaretle(aday.id, mesaj);
    uyari("tdm gönderim hata", mesaj);
    try {
      const chatId = await ayarOku(AYAR_ANAHTARLARI.telegramChatId);
      if (chatId) {
        await telegramGonder(
          chatId,
          `DM gönderilemedi (#${aday.ilanId}): ${mesaj.slice(0, 200)}`
        );
      }
    } catch {
      /* ignore */
    }
  }
}

async function main() {
  const { apiId, apiHash, oturum } = ortamKontrol();

  const n = await kaynaklariYukle();
  log(`Başlıyor. AKTİF grup: ${n}. AI kuyruğa yazar, OpenAI çağırmaz.`);

  istemci = new TelegramClient(new StringSession(oturum), apiId, apiHash, {
    connectionRetries: 10,
    autoReconnect: true,
    retryDelay: 2000,
  });

  await istemci.connect();
  const ben = await istemci.getMe();
  log(
    `Bağlandı: ${"firstName" in ben ? ben.firstName : ""} (@${
      "username" in ben && ben.username ? ben.username : "-"
    })`
  );
  aktivite();

  // Catch-up'tan ÖNCE dinle — restart sırasında catch-up sürerken gelen
  // canlı mesajlar kaçmasın. Çift işleme: mesajlariKuyrugaAl dedup eder.
  istemci.addEventHandler(mesajiIsle, new NewMessage({ incoming: true }));
  await kacanlariYakala(istemci);

  // Telegram "kanal çok uzun" derse (fark kapatılmadı) o grubu hemen yokla.
  istemci.addEventHandler(
    (update: Api.TypeUpdate) => {
      if (!(update instanceof Api.UpdateChannelTooLong) || !istemci) return;
      const k = kaynaklar.get(`-100${update.channelId.toString()}`);
      if (!k) return;
      grupYokla(istemci, k, {
        maxSayfa: YOKLAMA_MAX_SAYFA,
        kacakSay: true,
        hataYaz: false,
        etiket: "yoklama(too-long)",
      })
        .then((r) => {
          if (r && r.mesaj > 0) log(`ChannelTooLong #${k.id}: ${r.mesaj} mesaj, kuyruk +${r.kuyruk}`);
        })
        .catch((e) => uyari("ChannelTooLong yoklama", e instanceof Error ? e.message : e));
    },
    new Raw({ types: [Api.UpdateChannelTooLong] })
  );

  // Periyodik yoklama: bir tur bitince sıradaki kurulur (turlar üst üste binmez).
  let kapaniyor = false;
  let yoklamaTimer: ReturnType<typeof setTimeout> | null = null;
  const yoklamaKur = () => {
    if (kapaniyor) return;
    yoklamaTimer = setTimeout(async () => {
      try {
        if (istemci?.connected && (await yoklamaTuru(istemci))) aktivite();
      } catch (e) {
        uyari("yoklama turu", e instanceof Error ? e.message : e);
      }
      yoklamaKur();
    }, YOKLAMA_ARA_MS);
  };
  yoklamaKur();

  const tdmTimer = setInterval(() => {
    if (!istemci?.connected) return;
    tdmKuyrukIsle(istemci).catch((e) =>
      uyari("tdm kuyruk", e instanceof Error ? e.message : e)
    );
  }, 5_000);

  const cevapYokTimer = setInterval(() => {
    import("@/lib/kaynaklar/telegramDm")
      .then(({ tdmCevapYokIsle }) => tdmCevapYokIsle())
      .then((n) => {
        if (n > 0) log(`CEVAP_YOK işaretlendi: ${n}`);
      })
      .catch((e) =>
        uyari("tdm cevap yok", e instanceof Error ? e.message : e)
      );
  }, 15 * 60_000);

  const kaynakTimer = setInterval(async () => {
    try {
      const oncekiIdler = new Set(kaynaklar.keys());
      const adet = await kaynaklariYukle();
      log(`Kaynak yenilendi: ${adet} grup`);
      if (istemci?.connected) {
        // Yeni takibe giren her grup (yeniden katılınan eski gruplar dahil — eski
        // sonMesajId ilk okumayı atlatıyordu) son N mesajla okunur. Dedup: sahiplenme + kuyruk.
        const yeniKatilinanlar = [...kaynaklar.values()].filter(
          (k) => !oncekiIdler.has(k.chatId)
        );
        for (const k of yeniKatilinanlar.slice(0, 5)) {
          if (mesgulGruplar.has(k.id)) continue;
          mesgulGruplar.add(k.id);
          try {
            const varlik = await varlikGetir(istemci, k);
            if (!varlik) continue;
            const r = await ilkOku(istemci, k, varlik, 2, "ilk okuma");
            log(`Yeni grup ilk okuma #${k.id} "${k.ad}": +${r.kuyruk} aday`);
          } catch (e) {
            uyari("yeni grup ilk okuma", k.ad, e instanceof Error ? e.message : e);
          } finally {
            mesgulGruplar.delete(k.id);
          }
        }
      }
    } catch (e) {
      uyari("kaynak yenileme", e);
    }
  }, KAYNAK_YENILE_MS);

  let heartbeatHata = 0;
  let kopukBas: number | null = null;
  const saglikTimer = setInterval(async () => {
    try {
      if (istemci?.connected) {
        await istemci.getMe();
        heartbeatHata = 0;
      }
    } catch (e) {
      heartbeatHata += 1;
      uyari("heartbeat", e instanceof Error ? e.message : e);
    }
    const bagli = Boolean(istemci?.connected);
    if (bagli) kopukBas = null;
    else if (kopukBas === null) kopukBas = Date.now();

    const notlar = [
      bagli ? `${kaynaklar.size} grup` : "Telegram hesabı bağlı değil, yeniden bağlanıyor",
      sonYoklamaOzet,
      kacakToplam > 0 ? `açılıştan beri yoklamanın yakaladığı kaçak: ${kacakToplam}` : "",
      uyariKanaliHata || "",
    ].filter(Boolean);
    await nabizYaz("telegram", bagli ? "BAGLI" : "KOPTU", notlar.join(" · "));

    // Sağlık = okuma başarısı (canlı olay / yoklama turu), mesaj trafiği değil:
    // sessiz gruplar boş alarm üretmez; yoklama 30 dk başarısızsa uyarır.
    if (kopukBas !== null && Date.now() - kopukBas >= KOPUK_ESIK_MS) {
      await saglikUyarisiGonder(
        `Bağlantı ${Math.round((Date.now() - kopukBas) / 60000)} dakikadır kopuk.`
      );
    } else if (heartbeatHata >= HEARTBEAT_HATA_ESIK) {
      await saglikUyarisiGonder(`Telegram getMe art arda ${heartbeatHata} kez başarısız.`);
    } else {
      const sessiz = Date.now() - sonAktivite;
      if (sessiz >= SAGLIK_ESIK_MS) {
        await saglikUyarisiGonder(
          `Son ${Math.round(sessiz / 60000)} dakikadır başarılı okuma (yoklama) yok (bağlantı/okuyucu?).`
        );
      }
    }
  }, SAGLIK_KONTROL_MS);

  const kapat = async (sinyal: string) => {
    log(`${sinyal} — kapanıyor...`);
    kapaniyor = true;
    if (yoklamaTimer) clearTimeout(yoklamaTimer);
    clearInterval(kaynakTimer);
    clearInterval(saglikTimer);
    clearInterval(tdmTimer);
    clearInterval(cevapYokTimer);
    try {
      await istemci?.disconnect();
    } catch {
      /* */
    }
    await prisma.$disconnect().catch(() => null);
    process.exit(0);
  };
  process.on("SIGTERM", () => void kapat("SIGTERM"));
  process.on("SIGINT", () => void kapat("SIGINT"));

  log(`Olay dinleyici aktif (NewMessage) + ${YOKLAMA_ARA_MS / 1000} sn'de bir yoklama.`);
}

main().catch(async (e) => {
  console.error("[telegram-daemon] ölümcül:", e);
  await prisma.$disconnect().catch(() => null);
  process.exit(1);
});
