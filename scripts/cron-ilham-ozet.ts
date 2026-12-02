/** Sabah 08:30: son 24 saatin en iyi 3 ilham fikri — İlham Perisi uygulamasının kendi bildirimiyle. */
import { ilhamFikirleri, periBildir } from "@/lib/ilham";

async function main() {
  const sinir = Date.now() - 24 * 3600e3;
  const son = (await ilhamFikirleri())
    .filter((f) => new Date(f.tarih).getTime() >= sinir)
    .sort((a, b) => b.fayda - a.fayda || a.zorluk - b.zorluk)
    .slice(0, 3);
  if (son.length === 0) {
    console.log("İlham özet: gönderilecek yok");
    return;
  }
  const n = await periBildir({
    baslik: `☀️ Bugünün ${son.length} ilham fikri`,
    metin: son.map((f) => `• ${f.baslik}`).join("\n"),
    url: "/peri",
  });
  console.log("İlham özet gönderildi:", n, "cihaz");
}

main().then(
  () => process.exit(),
  (e) => {
    console.error(e);
    process.exit(1);
  }
);
