/**
 * Sürekli GramJS okuyucu — olay tabanlı (NewMessage), polling yok.
 * Ön filtre / satır hash: mesajlariKuyrugaAl (OpenAI çağırmaz).
 *
 * Çalıştırma (VPS):
 *   npm run telegram:daemon
 * systemd: deploy/yukavci-telegram.service
 */
import { TelegramClient, utils, Api, errors } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import { NewMessage, type NewMessageEvent } from "telegram/events/index.js";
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

type Kaynak = {
  id: number;
  chatId: string;
  kullaniciAdi: string | null;
  sonMesajId: number | null;
  ad: string;
};

let sonAktivite = Date.now();
let sonUyari = 0;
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
  if (!sonuc.basarili) uyari("Sağlık uyarısı gönderilemedi:", sonuc.hata);
  else log("Sağlık uyarısı gönderildi.");
}

async function entityBul(client: TelegramClient, k: Kaynak) {
  if (k.kullaniciAdi) {
    try {
      return await client.getEntity(k.kullaniciAdi);
    } catch {
      /* chatId dene */
    }
  }
  try {
    return await client.getEntity(k.chatId);
  } catch {
    return null;
  }
}

/** Açılışta sonMesajId'den bu yana kaçan mesajları bir kez çeker.
 *  reverse+minId ile eskiden yeniye sayfalar — limit=80 tek pencerede
 *  ortadaki mesajları atlamaz. sonMesajId her zaman Math.max ile ilerler.
 */
async function kacanlariYakala(client: TelegramClient) {
  log(`Catch-up başlıyor (${kaynaklar.size} grup)...`);
  for (const k of kaynaklar.values()) {
    try {
      const varlik = await entityBul(client, k);
      if (!varlik) {
        await mesajlariKuyrugaAl([
          {
            id: k.id,
            sonMesajId: k.sonMesajId,
            mesajlar: [],
            hata: "Could not find the input entity (dialogda yok)",
          },
        ]);
        continue;
      }
      if (varlik instanceof Api.Channel && varlik.left === true) {
        await mesajlariKuyrugaAl([
          {
            id: k.id,
            sonMesajId: k.sonMesajId,
            mesajlar: [],
            hata: "Gruptan ayrılmış (left=true)",
          },
        ]);
        continue;
      }

      const SAYFA = 100;
      const MAX_SAYFA = 40; // güvenlik: ~4000 mesaj
      let cursor = k.sonMesajId ?? 0;
      let toplamMesaj = 0;
      let toplamKuyruk = 0;

      if (!k.sonMesajId) {
        // İlk okuma: en son N mesaj (yeniden eskiye)
        const mesajlar = await client.getMessages(varlik, {
          limit: ILK_OKUMA_ADEDI,
        });
        const hamGelen = mesajlar.filter((m) => m instanceof Api.Message) as Api.Message[];
        const metinler: {
          mesajId: number;
          metin: string;
          zaman: Date | null;
          entities: unknown[] | null;
          gonderenUserId: string | null;
        }[] = [];
        let ilkOcrSayac = 0;
        for (const m of hamGelen) {
          const zMetin = await zenginTelegramMetni(client, m, k.ad, ilkOcrSayac < 3);
          if (gorselMedyaVarMi(m)) ilkOcrSayac += 1;
          if (!zMetin) continue;
          metinler.push({
            mesajId: m.id,
            metin: zMetin,
            zaman: m.date ? new Date(m.date * 1000) : null,
            entities: (m.entities as unknown[]) ?? null,
            gonderenUserId: gonderenUserIdBul(m),
          });
        }
        const enBuyuk = mesajlar.reduce((s, m) => (m.id > s ? m.id : s), 0);

        try {
          const { mesajdanHasatEt } = await import("@/lib/kaynaklar/linkHasat");
          let hasatYeni = 0;
          for (const m of metinler) {
            const h = await mesajdanHasatEt(
              m.metin,
              { id: k.id, ad: k.ad },
              m.entities,
              istemci
            );
            hasatYeni += h.yeni;
            if (h.kisiBot > 0 || h.cozulemedi > 0) {
              log(
                `catch-up hasat filtre #${k.id}: grup=${h.grup} kisiBot=${h.kisiBot} cozulemedi=${h.cozulemedi}`
              );
            }
          }
          if (hasatYeni > 0) log(`catch-up hasat #${k.id}: +${hasatYeni}`);
        } catch (e) {
          uyari("catch-up hasat", e instanceof Error ? e.message : e);
        }

        const rapor = await mesajlariKuyrugaAl([
          {
            id: k.id,
            sonMesajId: enBuyuk > 0 ? enBuyuk : k.sonMesajId,
            mesajlar: metinler.map(({ mesajId, metin, gonderenUserId, zaman }) => ({
              mesajId,
              metin,
              gonderenUserId,
              zaman,
            })),
          },
        ]);
        if (enBuyuk > 0) k.sonMesajId = Math.max(k.sonMesajId ?? 0, enBuyuk);
        toplamMesaj = metinler.length;
        toplamKuyruk = rapor.kuyruga;
      } else {
        // Restart gap: minId'den itibaren eskiden yeniye sayfala
        for (let sayfa = 0; sayfa < MAX_SAYFA; sayfa++) {
          const mesajlar = await client.getMessages(varlik, {
            limit: SAYFA,
            minId: cursor,
            reverse: true,
          });
          if (mesajlar.length === 0) break;

          const hamGelen = mesajlar.filter((m) => m instanceof Api.Message) as Api.Message[];
          const metinler: {
            mesajId: number;
            metin: string;
            zaman: Date | null;
            entities: unknown[] | null;
            gonderenUserId: string | null;
          }[] = [];
          let sayfaOcrSayac = 0;
          const simdiSn = Math.floor(Date.now() / 1000);
          for (const m of hamGelen) {
            const tazeMi = !m.date || simdiSn - m.date <= 4 * 3600;
            const oncekiOcrBoyut = tgOkunanFotolar.size;
            const zMetin = await zenginTelegramMetni(client, m, k.ad, tazeMi && sayfaOcrSayac < 6);
            if (tgOkunanFotolar.size > oncekiOcrBoyut) sayfaOcrSayac += 1;
            if (!zMetin) continue;
            metinler.push({
              mesajId: m.id,
              metin: zMetin,
              zaman: m.date ? new Date(m.date * 1000) : null,
              entities: (m.entities as unknown[]) ?? null,
              gonderenUserId: gonderenUserIdBul(m),
            });
          }
          const enBuyuk = mesajlar.reduce((s, m) => (m.id > s ? m.id : s), 0);

          try {
            const { mesajdanHasatEt } = await import("@/lib/kaynaklar/linkHasat");
            let hasatYeni = 0;
            for (const m of metinler) {
              const h = await mesajdanHasatEt(
                m.metin,
                { id: k.id, ad: k.ad },
                m.entities,
                istemci
              );
              hasatYeni += h.yeni;
              if (h.kisiBot > 0 || h.cozulemedi > 0) {
                log(
                  `catch-up hasat filtre #${k.id}: grup=${h.grup} kisiBot=${h.kisiBot} cozulemedi=${h.cozulemedi}`
                );
              }
            }
            if (hasatYeni > 0) log(`catch-up hasat #${k.id}: +${hasatYeni}`);
          } catch (e) {
            uyari("catch-up hasat", e instanceof Error ? e.message : e);
          }

          const rapor = await mesajlariKuyrugaAl([
            {
              id: k.id,
              sonMesajId: enBuyuk > 0 ? enBuyuk : cursor,
              mesajlar: metinler.map(({ mesajId, metin, gonderenUserId, zaman }) => ({
                mesajId,
                metin,
                gonderenUserId,
                zaman,
              })),
            },
          ]);
          toplamMesaj += metinler.length;
          toplamKuyruk += rapor.kuyruga;
          if (enBuyuk > 0) {
            cursor = enBuyuk;
            k.sonMesajId = Math.max(k.sonMesajId ?? 0, enBuyuk);
          }
          if (mesajlar.length < SAYFA) break;
        }
        // Sessiz grup: yeni mesaj yoksa bile sonTarama tazele (budama/teşhis)
        if (toplamMesaj === 0) {
          await mesajlariKuyrugaAl([
            {
              id: k.id,
              sonMesajId: k.sonMesajId,
              mesajlar: [],
            },
          ]);
        }
      }

      if (toplamMesaj > 0) {
        log(
          `catch-up #${k.id}: ${toplamMesaj} mesaj, kuyruk +${toplamKuyruk}`
        );
      }
    } catch (e) {
      uyari(
        "catch-up hata",
        k.chatId,
        e instanceof Error ? e.message : e
      );
    }
  }
  aktivite();
  log("Catch-up bitti.");
}

async function mesajiIsle(event: NewMessageEvent) {
  aktivite();
  const msg = event.message;
  if (!msg) return;

  const hamDuz = typeof msg.message === "string" ? msg.message.trim() : "";
  const fromUser = gonderenUserIdBul(msg);

  // Özel sohbet cevabı (gönderdiğimiz DM'e yanıt)
  try {
    const peerStr = utils.getPeerId(msg.peerId);
    const grupMu = kaynaklar.has(String(peerStr));
    if (!grupMu && fromUser && hamDuz) {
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
        const yeniKatilinanlar = [...kaynaklar.values()].filter(
          (k) => !oncekiIdler.has(k.chatId) && !k.sonMesajId
        );
        for (const k of yeniKatilinanlar.slice(0, 5)) {
          try {
            const varlik = await entityBul(istemci, k);
            if (!varlik) continue;
            const mesajlar = await istemci.getMessages(varlik, { limit: ILK_OKUMA_ADEDI });
            const hamGelen = mesajlar.filter((m) => m instanceof Api.Message) as Api.Message[];
            const metinler: { mesajId: number; metin: string; gonderenUserId: string | null; zaman: Date | null }[] = [];
            let ilkYeniOcr = 0;
            for (const m of hamGelen) {
              const z = await zenginTelegramMetni(istemci, m, k.ad, ilkYeniOcr < 2);
              if (gorselMedyaVarMi(m)) ilkYeniOcr += 1;
              if (z) {
                metinler.push({
                  mesajId: m.id,
                  metin: z,
                  gonderenUserId: gonderenUserIdBul(m),
                  zaman: m.date ? new Date(m.date * 1000) : null,
                });
              }
            }
            const enBuyuk = mesajlar.reduce((s, m) => (m.id > s ? m.id : s), 0);
            const rapor = await mesajlariKuyrugaAl([
              { id: k.id, sonMesajId: enBuyuk > 0 ? enBuyuk : null, mesajlar: metinler },
            ]);
            if (enBuyuk > 0) k.sonMesajId = enBuyuk;
            log(`Yeni grup ilk okuma #${k.id} "${k.ad}": +${rapor.kuyruga} aday`);
          } catch (e) {
            uyari("yeni grup ilk okuma", k.ad, e instanceof Error ? e.message : e);
          }
        }
      }
    } catch (e) {
      uyari("kaynak yenileme", e);
    }
  }, KAYNAK_YENILE_MS);

  const saglikTimer = setInterval(async () => {
    try {
      if (istemci?.connected) {
        await istemci.getMe();
      }
    } catch (e) {
      uyari("heartbeat", e instanceof Error ? e.message : e);
    }
    await nabizYaz(
      "telegram",
      istemci?.connected ? "BAGLI" : "KOPTU",
      istemci?.connected ? `${kaynaklar.size} grup` : "Telegram hesabı bağlı değil, yeniden bağlanıyor"
    );

    const sessiz = Date.now() - sonAktivite;
    if (sessiz >= SAGLIK_ESIK_MS) {
      await saglikUyarisiGonder(
        `Son ${Math.round(sessiz / 60000)} dakikadır aktivite yok (bağlantı/okuyucu?).`
      );
    }
  }, SAGLIK_KONTROL_MS);

  const kapat = async (sinyal: string) => {
    log(`${sinyal} — kapanıyor...`);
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

  log("Olay dinleyici aktif (NewMessage). Polling yok.");
}

main().catch(async (e) => {
  console.error("[telegram-daemon] ölümcül:", e);
  await prisma.$disconnect().catch(() => null);
  process.exit(1);
});
