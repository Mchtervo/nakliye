/**
 * Disk doluluk — %80+ ise Telegram uyarısı. Cron saatte bir bakar; aynı uyarı
 * günde bir gider, durum kötüleşirse hemen (bkz. lib/diskUyari.ts).
 */
import { execFileSync } from "node:child_process";
import { prisma } from "@/lib/prisma";
import { AYAR_ANAHTARLARI, ayarOku, ayarYaz } from "@/lib/ayarlar";
import { telegramGonder, htmlKacis } from "@/lib/bildirim/telegram";
import { diskBasamagi, diskDurumOku, diskUyarisiGonderilsinMi } from "@/lib/diskUyari";

const ESİK = Number(process.env.DISK_UYARI_YUZDE || 80);

function kokKullanim(): { yuzde: number; satir: string } {
  const out = execFileSync("df", ["-P", "/"], { encoding: "utf8" });
  const satir = out.trim().split("\n").at(-1) || "";
  const parca = satir.split(/\s+/);
  const yuzde = Number(String(parca[4] || "").replace("%", ""));
  return {
    yuzde: Number.isFinite(yuzde) ? yuzde : -1,
    satir: satir.trim(),
  };
}

async function main() {
  const { yuzde, satir } = kokKullanim();
  console.log(`[cron-disk] ${yuzde}% — ${satir}`);
  if (yuzde < 0) throw new Error("df parse edilemedi");

  const basamak = diskBasamagi(yuzde, ESİK);
  if (basamak === 0) return;
  const onceki = diskDurumOku(await ayarOku(AYAR_ANAHTARLARI.diskUyariDurumu));
  if (!diskUyarisiGonderilsinMi(basamak, onceki, Date.now())) {
    console.log("[cron-disk] uyarı yakın zamanda gitti, tekrar yok");
    return;
  }

  const chatId = await ayarOku(AYAR_ANAHTARLARI.telegramChatId);
  const metin =
    `<b>Sunucunun diski %${yuzde} dolu</b>\n` +
    `Telefonunla ilgisi yok. Yük çekme şu an etkilenmez; %95'i geçerse durabilir.\n` +
    `<code>${htmlKacis(satir)}</code>`;

  if (!chatId) {
    console.warn("[cron-disk] telegram_chat_id yok");
    return;
  }
  const sonuc = await telegramGonder(chatId, metin);
  if (!sonuc.basarili) throw new Error(sonuc.hata || "telegram hata");
  await ayarYaz(AYAR_ANAHTARLARI.diskUyariDurumu, JSON.stringify({ basamak, an: Date.now() }));
  console.log("[cron-disk] uyarı gönderildi");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
