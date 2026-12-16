/**
 * Pazar 20:00 — "Haftanın efsaneleri": son 7 günün fikirlerinden Claude (üyelik, araçsız) tek sayfalık
 * rapor yazar: en iyi 10, dünya nereye gidiyor, projelerimiz için önce ne yapmalı. Peri'nin üstünde görünür + bildirim.
 */
import { spawn } from "child_process";
import { existsSync, readFileSync, mkdirSync } from "fs";
import { promises as fs } from "fs";
import path from "path";
import { ILHAM_DIR, fikirProjeleri, ilhamFikirleri, periBildir } from "@/lib/ilham";

const ENV_DOSYA = process.env.ILHAM_ENV || "/home/yukavci/.ilham.env";

function anahtar(): string | null {
  if (!existsSync(ENV_DOSYA)) return null;
  return readFileSync(ENV_DOSYA, "utf8").match(/^CLAUDE_CODE_OAUTH_TOKEN=(.+)$/m)?.[1].trim() ?? null;
}

async function main() {
  const k = anahtar();
  if (!k) return console.log("Haftalık: anahtar yok");
  const sinir = Date.now() - 7 * 864e5;
  const hafta = (await ilhamFikirleri()).filter((f) => new Date(f.tarih).getTime() >= sinir);
  if (hafta.length < 3) return console.log("Haftalık: yeterli fikir yok");
  const liste = hafta
    .map((f) => `- [${f.kategori}] ${f.baslik} (fayda ${f.fayda}, zorluk ${f.zorluk}, ${fikirProjeleri(f).join("/")}${f.oy ? `, patron: ${f.oy}` : ""}) ${f.url}\n  ${f.bize_fikir.slice(0, 300)}`)
    .join("\n");
  // 💰 Para ve fırsat gözü: "firsat" projesine ya da para-urun temasına düşen fikirler (gelir kanıtıyla)
  const para = hafta
    .filter((f) => fikirProjeleri(f).includes("firsat") || f.tema === "para-urun" || f.gelir_iddiasi)
    .filter((f) => !fikirProjeleri(f).includes("sunnet"))
    .sort((a, b) => b.fayda - a.fayda)
    .slice(0, 12);
  const paraListe = para
    .map((f) => {
      const kim = f.paylasim || f.url;
      const kanit = f.gelir_kanit ? f.gelir_kanit : "kanıtsız";
      return `- ${f.baslik} | kim / link: ${kim}${f.paylasim && f.url !== f.paylasim ? ` (kaynak: ${f.url})` : ""}
  ne yapmış: ${f.ne_yapmislar.slice(0, 280)}
  gelir iddiası: ${f.gelir_iddiasi || f.etki || "yok"} | gelir kanıtı: ${kanit}
  bize: ${f.bize_fikir.slice(0, 260)} | sektör: ${f.sektor || "-"} | maliyet: ${f.maliyet || f.kendimiz_yapariz?.slice(0, 120) || "-"} | süre: ${f.sure || "-"}`;
    })
    .join("\n");
  const istem = `Sen patronun "ikinci beyni"sin. Aşağıda İlham Perisi'nin bu hafta bulduğu ${hafta.length} fikir var.
Türkçe, sade esnaf diliyle, tek sayfalık "Haftanın efsaneleri" raporu yaz (markdown, en fazla ~700 kelime):
1. **Bu hafta dünya nereye gitti:** 3-4 madde (yapay zekâda öne çıkan akım).
2. **Haftanın en iyi 10'u:** her biri tek satır — ne + neden önemli (linkle).
3. **Önce bunu yapalım:** projelerimiz için en kazançlı 3 iş, hangi projeye, tahmini süre. Patronun "yap" dediklerine öncelik ver.
4. **💰 Para fikirleri:** yalnız aşağıdaki "Para ve fırsat" listesinden en iyi 3-6 madde. Her madde: ne yapmış · kim (link) ·
   gelir kanıtı (kanıt linki varsa link, yoksa açıkça "kanıtsız") · Türkiye'de bize nasıl uyar (hangi sektör: emlak, araç kiralama,
   düğün / foto-video, nakliye, yerel işletme, ajans) · tahmini maliyet. Gelir rakamını süsleme; kanıtsızsa "iddia" de.
   Liste boşsa "Bu hafta gelir kanıtlı para fikri gelmedi." yaz.
Sadece aşağıdaki listelere dayan, uydurma.

${liste}

## Para ve fırsat listesi (${para.length})
${paraListe || "(boş)"}`;
  const calisma = path.join(ILHAM_DIR, "calisma");
  mkdirSync(calisma, { recursive: true });
  const cikti = await new Promise<string>((coz) => {
    const p = spawn("claude", ["-p", "--output-format", "json", "--max-turns", "3", "--disallowedTools", "Bash", "Edit", "Write", "Read", "Glob", "Grep", "WebSearch", "WebFetch", "Agent", "Task"], {
      cwd: calisma,
      env: { PATH: process.env.PATH, HOME: process.env.HOME, LANG: "C.UTF-8", CLAUDE_CODE_OAUTH_TOKEN: k },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let out = "";
    const z = setTimeout(() => p.kill("SIGTERM"), 10 * 60 * 1000);
    p.stdout.on("data", (d) => (out += d));
    p.on("close", () => {
      clearTimeout(z);
      coz(out);
    });
    p.stdin.end(istem);
  });
  let metin = "";
  try {
    metin = (JSON.parse(cikti) as { result?: string }).result ?? "";
  } catch {
    metin = "";
  }
  if (!metin.trim()) return console.log("Haftalık: rapor üretilemedi");
  const dosya = path.join(ILHAM_DIR, "haftalik.json");
  let eski: { tarih: string; metin: string }[] = [];
  try {
    eski = JSON.parse(await fs.readFile(dosya, "utf8"));
  } catch {
    /* ilk */
  }
  await fs.writeFile(dosya, JSON.stringify([{ tarih: new Date().toISOString(), metin }, ...eski].slice(0, 26)), "utf8");
  const n = await periBildir({ baslik: "🏆 Haftanın efsaneleri hazır", metin: `Bu haftanın ${hafta.length} fikrinden en iyileri ve önce ne yapmalı — dokun, oku.`, url: "/peri" });
  console.log(`Haftalık rapor yazıldı, bildirim ${n} cihaz`);
}

main().then(
  () => process.exit(),
  (e) => {
    console.error(e);
    process.exit(1);
  }
);
