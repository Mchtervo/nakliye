/**
 * Peri'nin gece ayıklayıcısı (patron isteği 13.12): eskiyen fikirleri sayfalardan kaldırır.
 *   npm run ts -- scripts/cron-ilham-eskit.ts          → yeni fikir gelen konuları tara
 *   npm run ts -- scripts/cron-ilham-eskit.ts --hepsi  → bütün konuları baştan tara
 *   npm run ts -- scripts/cron-ilham-eskit.ts --dene   → sadece yazdır, işaretleme
 * SİLMEZ: fikir arşivde kalır, durum.json'a "eskidi" yazılır (lib/ilham ilhamEskit). Aramada "Eskidi" etiketiyle çıkar.
 * Patronun "Yap" / "Beğen" dediklerine dokunmaz; sonradan Yap/Beğen denirse geri gelir.
 * Eskime sebepleri: (1) aynı işi yapan daha yeni ve daha iyi araç/sürüm/sistem listede var, (2) birebir tekrar,
 * (3) süresi geçmiş ve faydası düşük (kural, yapay zekâsız).
 * GÜVENLİK: Claude'a araç verilmez; yalnız JSON önerir, betik doğrular.
 */
import { spawn } from "child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import path from "path";
import { ILHAM_DIR, type IlhamFikir, ilhamEskit, ilhamFikirleri, periBildir } from "@/lib/ilham";
import { TEMALAR, temaBilgi } from "@/lib/ilhamTema";

const ENV_DOSYA = process.env.ILHAM_ENV || "/home/yukavci/.ilham.env";
const DURUM = path.join(ILHAM_DIR, "eskit-durum.json");
const GUN = 86400000;
/** Kural: bu kadar günden eski + fayda ≤ 2 + oy yok → eskidi */
const SURE_GUN = 30;
/** Yerine yenisi gösterilmeden "eskidi" denebilmesi için en az yaş */
const YERINESIZ_GUN = 14;
/** Bir konudan tek seferde en fazla şu oranı eskit (yanlış toplu silmeye karşı) */
const AZAMI_ORAN = 0.3;
const GRUP = 140;
/** Kural (yapay zekâsız) ile tek gecede en fazla bu kadar fikir gizlenir */
const KURAL_TAVAN = 40;

const hepsi = process.argv.includes("--hepsi");
const dene = process.argv.includes("--dene");

function anahtar(): string | null {
  if (!existsSync(ENV_DOSYA)) return null;
  return readFileSync(ENV_DOSYA, "utf8").match(/^CLAUDE_CODE_OAUTH_TOKEN=(.+)$/m)?.[1].trim() ?? null;
}

function claude(istem: string, k: string): Promise<string> {
  const calisma = path.join(ILHAM_DIR, "calisma-eskit");
  mkdirSync(calisma, { recursive: true });
  const args = [
    "-p", "--output-format", "json", "--max-turns", "2",
    "--disallowedTools", "Bash", "Edit", "Write", "Read", "Glob", "Grep", "NotebookEdit", "MultiEdit", "WebSearch", "WebFetch", "Agent", "Task",
  ];
  return new Promise((coz) => {
    const p = spawn("claude", args, { cwd: calisma, env: { PATH: process.env.PATH, HOME: process.env.HOME, LANG: "C.UTF-8", CLAUDE_CODE_OAUTH_TOKEN: k }, stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    const z = setTimeout(() => p.kill("SIGTERM"), 10 * 60 * 1000);
    p.stdout.on("data", (d) => (out += d));
    p.on("close", () => {
      clearTimeout(z);
      try {
        coz((JSON.parse(out) as { result?: string }).result ?? "");
      } catch {
        coz("");
      }
    });
    p.stdin.end(istem);
  });
}

const korunur = (f: IlhamFikir) => f.oy === "yap" || f.oy === "begen";
const satir = (f: IlhamFikir) =>
  `${f.id} | ${f.tarih.slice(0, 10)} | fayda ${f.fayda}/5${korunur(f) ? " | [KORUNUR]" : ""} | ${f.baslik.replace(/\s+/g, " ").slice(0, 90)} | ${f.ne_yapmislar.replace(/\s+/g, " ").slice(0, 150)}`;

function istemYaz(konu: string, grup: IlhamFikir[]) {
  return `Sen İlham Perisi'nin arşiv editörüsün. Bugün ${new Date().toISOString().slice(0, 10)}.
Aşağıda "${konu}" konusundaki fikirler var (en yeni üstte). Biçim: id | tarih | fayda | başlık | ne yapmışlar.
Görevin: artık sayfada durmasına gerek OLMAYAN, eskimiş fikirleri bulmak. Sadece şu durumlarda işaretle:
1. Aynı işi yapan DAHA YENİ ve DAHA İYİ bir araç / sürüm / sistem / yöntem bu listede var (ör. aynı aracın yeni sürümü, aynı işi daha iyi yapan yeni model). "yerine" = o yeni fikrin id'si; yeni olanın tarihi daha yeni olmalı.
2. Birebir tekrar: aynı araç / aynı link / aynı haber. Daha az bilgi veren eskisini işaretle, "yerine" = kalan.
3. Listeden açıkça anlaşılıyorsa artık geçersiz (kapanmış ürün, yerini başka şey almış eski model). Emin değilsen işaretleme.
Sadece "eski tarihli" diye işaretleme. Farklı işe yarayan iki araç birbirinin yerine geçmez. [KORUNUR] olanları ASLA işaretleme (ama "yerine" olarak gösterebilirsin).
Listenin en fazla %30'unu işaretle. Hiçbiri yoksa boş liste dön.
SADECE şu JSON'u yaz, başka hiçbir şey yazma:
{"eskiyen":[{"id":"...","yerine":"... ya da null","neden":"Türkçe, en fazla 90 karakter, ör. 'Yerine X 2.0 çıktı, aynı işi daha iyi yapıyor'"}]}

FİKİRLER:
${grup.map(satir).join("\n")}`;
}

function ayikla(cikti: string): { id: string; yerine?: string | null; neden: string }[] {
  const m = cikti.match(/\{[\s\S]*\}/);
  if (!m) return [];
  try {
    const j = JSON.parse(m[0]) as { eskiyen?: unknown };
    return Array.isArray(j.eskiyen) ? (j.eskiyen as { id: string; yerine?: string | null; neden: string }[]).filter((x) => x && typeof x.id === "string" && typeof x.neden === "string") : [];
  } catch {
    return [];
  }
}

async function main() {
  const tum = await ilhamFikirleri();
  const simdi = Date.now();
  const durum: { son?: string } = existsSync(DURUM) ? JSON.parse(readFileSync(DURUM, "utf8")) : {};
  const aday = tum.filter((f) => !f.eskidi && f.oy !== "begenme");
  const isaret: { id: string; neden: string; yerine?: string }[] = [];

  // (3) Kural: süresi geçmiş + faydası düşük + patron oy vermemiş
  for (const f of [...aday].reverse()) // en eskiden başla
    if (isaret.length < KURAL_TAVAN && !f.oy && f.fayda <= 2 && simdi - Date.parse(f.tarih) > SURE_GUN * GUN) isaret.push({ id: f.id, neden: `${SURE_GUN} günü geçti, faydası düşük (${f.fayda}/5)` });
  const kuralSayi = isaret.length;
  const kuraldaki = new Set(isaret.map((x) => x.id));

  // (1)(2) Yapay zekâ: yeni fikir gelen konularda "yerini yenisi aldı / tekrar"
  const k = anahtar();
  const ozet: string[] = [];
  let hataVar = false;
  if (!k) console.log("Eskit: anahtar yok, yalnız kural çalıştı");
  else
    for (const t of TEMALAR) {
      const grup = aday.filter((f) => (f.tema ?? "") === t.kod && !kuraldaki.has(f.id)).slice(0, GRUP);
      if (grup.length < 2) continue;
      if (!hepsi && durum.son && !grup.some((f) => f.tarih > durum.son!)) continue;
      const cikti = await claude(istemYaz(temaBilgi(t.kod).ad, grup), k);
      const byId = new Map(grup.map((f) => [f.id, f]));
      if (!/\{[\s\S]*"eskiyen"[\s\S]*\}/.test(cikti)) {
        // Model cevap vermedi / bozuk döndü: "eskiyen yok" sayma, bu konu sonraki gece yine taransın
        hataVar = true;
        console.log(`${t.kod}: model cevabı alınamadı, sonraki gece tekrar`);
        continue;
      }
      const oneri = ayikla(cikti);
      const kabul: typeof isaret = [];
      for (const o of oneri) {
        const f = byId.get(o.id);
        if (!f || korunur(f) || kabul.some((x) => x.id === o.id)) continue;
        const y = o.yerine ? byId.get(o.yerine) : undefined;
        if (o.yerine && (!y || y.id === f.id || y.tarih < f.tarih)) continue; // yerine gösterilen daha yeni olmalı
        if (!y && simdi - Date.parse(f.tarih) < YERINESIZ_GUN * GUN) continue;
        kabul.push({ id: f.id, neden: o.neden.replace(/\s+/g, " ").trim().slice(0, 120), ...(y ? { yerine: y.id } : {}) });
      }
      const sinir = Math.max(1, Math.floor(grup.length * AZAMI_ORAN));
      const secilen = kabul.slice(0, sinir);
      isaret.push(...secilen);
      ozet.push(`${t.kod}: ${grup.length} fikir → ${secilen.length} eskidi${oneri.length !== secilen.length ? ` (öneri ${oneri.length})` : ""}`);
      console.log(ozet[ozet.length - 1]);
      for (const x of secilen) console.log(`   - ${byId.get(x.id)?.baslik.slice(0, 70)} ← ${x.neden}${x.yerine ? ` [yerine: ${byId.get(x.yerine)?.baslik.slice(0, 50)}]` : ""}`);
    }

  if (dene) return console.log(`DENEME: ${isaret.length} fikir eskiyecekti (kural ${kuralSayi}). Hiçbir şey yazılmadı.`);
  const n = await ilhamEskit(isaret);
  if (k && !hataVar) writeFileSync(DURUM, JSON.stringify({ son: tum[0]?.tarih ?? new Date().toISOString(), calisti: new Date().toISOString() }));
  console.log(`Eskit: ${n} fikir sayfalardan kaldırıldı (kural ${kuralSayi}); toplam görünen ${aday.length - n}`);
  if (n >= 5) await periBildir({ baslik: "🧹 Peri ayıkladı", metin: `${n} eski fikir sayfalardan kaldırıldı (yerini yenisi aldı / tekrar). Arşivde duruyor, aramada çıkar.`, url: "/peri" }).catch(() => 0);
}

main().then(
  () => process.exit(),
  (e) => {
    console.error(e);
    process.exit(1);
  }
);
