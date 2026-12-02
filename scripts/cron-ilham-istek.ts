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
  const r = spawnSync("npm", ["run", "-s", "ts", "--", "scripts/cron-ilham.ts", is.konu], { encoding: "utf8", timeout: 40 * 60 * 1000, env: process.env });
  const cikti = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  console.log(cikti.slice(-600));
  const son = await ilhamIstekleri();
  const x = son.find((y) => y.id === is.id);
  if (x) {
    const m = cikti.match(/(\d+) yeni fikir/);
    x.durum = r.status === 0 && m ? "bitti" : "hata";
    x.adet = m ? Number(m[1]) : 0;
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
