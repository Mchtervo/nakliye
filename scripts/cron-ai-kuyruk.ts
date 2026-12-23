/**
 * HamMesaj kuyruğunu AI ile çözer.
 * AI_KAPALI=true iken API erken döner (OpenAI yok).
 * Bütçe kesikken sessiz atlar; günde bir hatırlatma.
 */
import { prisma } from "@/lib/prisma";
import { kuyrugaBakim, kuyrugunuCoz } from "@/lib/kaynaklar/telegramUye";
import { AiHatasi, aiKapaliMi } from "@/lib/ai/istemci";
import { krediBekleniyorMu, krediBittiIsaretle, krediGeriGeldi } from "@/lib/ai/krediDurumu";
import { butceKesikHatirlat, butceMusaitMi } from "@/lib/ai/butce";

async function main() {
  const { koridorBakimGaranti } = await import("@/lib/ayarlarBakim");
  await koridorBakimGaranti();

  if (aiKapaliMi()) {
    console.log("[cron-ai-kuyruk] AI_KAPALI=true — atlandı.");
    return;
  }

  // Limit yükseldi / yeni gün → bayrak burada senkronize olur.
  if (!(await butceMusaitMi())) {
    const kalan = await prisma.hamMesaj.count({ where: { islendi: false } });
    await butceKesikHatirlat(kalan);
    return;
  }

  // Kredi bittiyse 15 dakikada bir dene; arada liste de silinmesin (yenileme gelmiyor)
  if (await krediBekleniyorMu()) {
    console.log("[cron-ai-kuyruk] OpenAI kredisi bitti — bekleniyor.");
    return;
  }

  // Arşivleme burada (sayfa açılışında değil)
  try {
    const { eskiIlanlariArsivle, arsivdenCanlandir } = await import(
      "@/lib/ilanTazelik"
    );
    await arsivdenCanlandir();
    await eskiIlanlariArsivle();
  } catch (e) {
    console.warn("[cron-ai-kuyruk] arsiv", e);
  }

  // İlan getirmeyen grupların mesajı AI'ye gitmesin (günde bir değerlendirilir)
  try {
    const { verimsizKaynaklariGuncelle, sessizMesajlariKapat } = await import(
      "@/lib/kaynaklar/verimsizKaynak"
    );
    await verimsizKaynaklariGuncelle();
    const kapanan = await sessizMesajlariKapat();
    if (kapanan > 0) console.log(`[cron-ai-kuyruk] sessiz kaynak: ${kapanan} mesaj AI'siz kapandı`);
    const { koridorDisiMesajlariKapat, jevKoridorEle, seferCevresiniYenidenOku, yanikDenemeleriIadeEt } = await import("@/lib/kaynaklar/koridorOnEleme");
    const sefer = await seferCevresiniYenidenOku();
    if (sefer > 0) console.log(`[cron-ai-kuyruk] sefer çevresi: ${sefer} mesaj yeniden okunacak`);
    const iade = await yanikDenemeleriIadeEt();
    if (iade > 0) console.log(`[cron-ai-kuyruk] yarıda kalan ${iade} mesajın deneme hakkı iade edildi`);
    const disi = await koridorDisiMesajlariKapat();
    if (disi > 0) console.log(`[cron-ai-kuyruk] koridor dışı rota: ${disi} mesaj AI'siz kapandı`);
    const jev = await jevKoridorEle();
    const { elemeArtir } = await import("@/lib/kaynaklar/elemeSayac");
    const sayac: Record<string, number> = {};
    if (kapanan) sayac.SESSIZ_KAYNAK = kapanan;
    if (disi) sayac.KORIDOR_ON = disi;
    if (jev.elenen) sayac.JEV_KORIDOR = jev.elenen;
    if (Object.keys(sayac).length) await elemeArtir(sayac);
    if (jev.soru > 0) console.log(`[cron-ai-kuyruk] jev koridor: ${jev.elenen}/${jev.soru} AI'siz kapandı`);
  } catch (e) {
    console.warn("[cron-ai-kuyruk] sessiz kaynak", e);
  }

  let rapor: Awaited<ReturnType<typeof kuyrugunuCoz>>;
  try {
    // Tur başına mesaj: dakikada 1 çalışan LIFO kuyrukta yoğun saatlerde birikme olmasın
    rapor = await kuyrugunuCoz(Number(process.env.AI_KUYRUK_TUR || 60));
  } catch (e) {
    if (e instanceof AiHatasi && e.kod === "KREDI_BITTI") {
      await krediBittiIsaretle();
      console.warn("[cron-ai-kuyruk] OpenAI kredisi bitti — mesajlar beklemede.");
      return;
    }
    throw e;
  }
  if ((rapor.cagriSayisi ?? 0) > 0) {
    const geri = await krediGeriGeldi();
    if (geri > 0) console.log(`[cron-ai-kuyruk] kredi geldi: ${geri} mesaj yeniden sırada`);
  }
  console.log(
    JSON.stringify({
      islenen: rapor.islenen,
      yeniIlan: rapor.yeniIlan,
      dedupAtlanan: rapor.dedupAtlanan ?? 0,
      bildirilen: rapor.bildirilen,
      kalan: rapor.kalan,
      hata: rapor.hata,
      geceErtelendi: rapor.geceErtelendi,
      bolgeElenen: rapor.bolgeElenen,
      cagriSayisi: rapor.cagriSayisi,
      mesajIdler: rapor.mesajIdler,
      funnel: rapor.funnel ?? {
        aiCevapBos: 0,
        rotaYok: 0,
        guvenDusuk: 0,
        satirEle: 0,
        aracRed: 0,
        tonajRed: 0,
        rotaDedup: 0,
        hashTekrar: 0,
        mesajTekrar: 0,
        maxDeneme: 0,
        aiHata: 0,
        dedupAtlanan: rapor.dedupAtlanan ?? 0,
        bolgeElenen: rapor.bolgeElenen ?? 0,
        cikisSay: 0,
        kayitHatasi: 0,
        yeniIlan: 0,
        sayilmayan: 0,
        sayilmayanIdler: [],
        guvenMinKayit: 15,
      },
    })
  );
  // İkinci şans ajanı: ücretsiz modelin attığı, telefonlu ve 2 koridor illi mesajları güçlü modelle bir kez daha oku
  if (!rapor.hata && !rapor.geceErtelendi && process.env.IKINCI_SANS !== "0") {
    try {
      const { ikinciSansTur } = await import("@/lib/kaynaklar/ikinciSans");
      const s = await ikinciSansTur(Number(process.env.IKINCI_SANS_TUR || 12));
      if (s.denenen > 0) console.log(`[ikinci-sans] denenen=${s.denenen} yeniIlan=${s.yeniIlan}`);
    } catch (e) {
      console.warn("[ikinci-sans]", e instanceof Error ? e.message.slice(0, 160) : e);
    }
  }

  if (rapor.kalan === 0) {
    try {
      await kuyrugaBakim();
    } catch (e) {
      console.warn("[cron-ai-kuyruk] bakim", e);
    }
  }
}

main()
  .catch((e) => {
    const mesaj = e instanceof Error ? e.stack || e.message : String(e);
    console.error(mesaj);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
