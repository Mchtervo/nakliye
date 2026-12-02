/**
 * "Peri'ye sor" kuyruğu (2 dakikada bir, cron): bekleyen ilk konuyu özel araştırma turuyla çalıştırır.
 */
import { spawnSync } from "child_process";
import { ilhamIstekleri, ilhamIstekYaz } from "@/lib/ilham";

async function main() {
  const l = await ilhamIstekleri();
  const is = [...l].reverse().find((x) => x.durum === "bekliyor");
  if (!is) return;
  is.durum = "calisiyor";
  await ilhamIstekYaz(l);
  const proje = is.tur === "proje";
  const r = proje
    ? spawnSync("npm", ["run", "-s", "ts", "--", "scripts/cron-ilham-proje.ts", is.id], { encoding: "utf8", timeout: 60 * 60 * 1000, env: process.env })
    : spawnSync("npm", ["run", "-s", "ts", "--", "scripts/cron-ilham.ts", is.konu], { encoding: "utf8", timeout: 40 * 60 * 1000, env: process.env });
  const cikti = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  console.log(cikti.slice(-600));
  const son = await ilhamIstekleri();
  const x = son.find((y) => y.id === is.id);
  if (x) {
    if (proje) {
      const s = cikti.match(/Proje dosyası yazıldı: ([a-z0-9-]+)/);
      x.durum = s ? "bitti" : "hata";
      x.slug = s?.[1];
    } else {
      const m = cikti.match(/(\d+) yeni fikir/);
      x.durum = r.status === 0 && m ? "bitti" : "hata";
      x.adet = m ? Number(m[1]) : 0;
    }
    await ilhamIstekYaz(son);
  }
}

main().then(
  () => process.exit(),
  (e) => {
    console.error(e);
    process.exit(1);
  }
);
