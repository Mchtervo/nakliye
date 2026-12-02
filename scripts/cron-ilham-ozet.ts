/** Sabah 08:30: son 24 saatin en iyi 3 ilham fikri yöneticinin telefonuna. */
import { ilhamFikirleri } from "@/lib/ilham";
import { pushGonder, pushKullanilabilir } from "@/lib/bildirim/push";

async function main() {
  const sinir = Date.now() - 24 * 3600e3;
  const son = (await ilhamFikirleri())
    .filter((f) => new Date(f.tarih).getTime() >= sinir)
    .sort((a, b) => b.fayda - a.fayda || a.zorluk - b.zorluk)
    .slice(0, 3);
  if (son.length === 0 || !pushKullanilabilir()) {
    console.log("İlham özet: gönderilecek yok");
    return;
  }
  await pushGonder({
    baslik: `💡 Bugünün ${son.length} ilham fikri`,
    metin: son.map((f) => `• ${f.baslik}`).join("\n"),
    detay: son.map((f) => `• ${f.baslik}\n  → ${f.bize_fikir}`).join("\n\n"),
    url: process.env.SITE_URL ? `${process.env.SITE_URL.replace(/\/$/, "").replace("://", "://peri.")}/peri` : "/peri",
  });
  console.log("İlham özet gönderildi:", son.length);
}

main().then(
  () => process.exit(),
  (e) => {
    console.error(e);
    process.exit(1);
  }
);
