/**
 * Koridor filtresini uygula:
 * 1) ai_koridor_iller yoksa varsayılan 8 ili yazar
 * 2) Koridor dışı YukIlani siler
 * 3) Son 7 gün ham mesajları yeniden kuyruğa alır
 *
 *   npm run ai:koridor-uygula
 */
import { prisma } from "@/lib/prisma";
import { aiTercihleriOku } from "@/lib/ayarlar";
import { koridorBakimGaranti } from "@/lib/ayarlarBakim";
import { koridorIlKumesi } from "@/lib/koridor";

async function main() {
  await koridorBakimGaranti();
  const tercih = await aiTercihleriOku();
  const iller = koridorIlKumesi(tercih.koridorIller);
  console.log(`[koridor] Aktif liste (${iller.length}): ${iller.join(", ")}`);
  console.log(
    `[koridor] ÖZET — koridordaki aktif ilan: ${await prisma.yukIlani.count()}`
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
