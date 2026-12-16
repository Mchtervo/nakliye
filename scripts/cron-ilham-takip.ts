/**
 * Sürekli takip (cron): patronun Peri'ye verdiği konular araştırma bitince KAPANMAZ.
 * Her turda sırası en eski konu seçilir, cron-ilham.ts takip kipinde (ILHAM_TAKIP=1) çalıştırılır:
 * o konuda son günlerde topluluklarda çıkan YENİ uygulama / özellik / kod / görsel işler aranır,
 * "kim ne yapmış, bize nerede yarar" diye fikir olarak eklenir (tekrar eden linkler zaten atılır).
 *
 * Liste: ILHAM_DIR/takip-konulari.json — patronun biten her isteği kendiliğinden eklenir (kimden:"claude" olanlar eklenmez).
 * Bir konuyu durdurmak için o kayıtta "aktif": false yap.
 */
import { spawnSync } from "child_process";
import { existsSync, readFileSync, renameSync, writeFileSync } from "fs";
import path from "path";
import { ILHAM_DIR, ilhamIstekleri } from "@/lib/ilham";

type TakipKonu = {
  id: string;
  baslik: string;
  konu: string;
  kaynak: string; // istek id ya da "elle"
  aktif: boolean;
  eklendi: string;
  son_tur?: string;
  tur_sayisi?: number;
  son_adet?: number;
  toplam_adet?: number;
  son_hata?: string;
};

const DOSYA = path.join(ILHAM_DIR, "takip-konulari.json");

function oku(): TakipKonu[] {
  try {
    const l = JSON.parse(readFileSync(DOSYA, "utf8"));
    return Array.isArray(l) ? (l as TakipKonu[]) : [];
  } catch {
    return [];
  }
}

function yaz(l: TakipKonu[]) {
  const gecici = `${DOSYA}.tmp`;
  writeFileSync(gecici, JSON.stringify(l, null, 2));
  renameSync(gecici, DOSYA);
}

/** Uzun istek metninden kısa başlık: ilk ":" ya da "." öncesi, en çok 70 harf */
function kisaBaslik(konu: string): string {
  const tek = konu.replace(/\s+/g, " ").trim();
  const kes = tek.split(/[:.;]\s/)[0] ?? tek;
  return (kes.length > 70 ? `${kes.slice(0, 67).replace(/\s+\S*$/, "")}…` : kes).trim();
}

async function main() {
  const liste = oku();
  // Biten istekleri listeye kat (konu araştırması da proje dosyası da)
  const bilinen = new Set(liste.map((x) => x.kaynak));
  for (const is of await ilhamIstekleri()) {
    if (is.durum !== "bitti" || !is.konu || bilinen.has(is.id)) continue;
    // Yalnız patronun panelden verdiği konular sürekli takibe girer; Claude/betik kuyruğa koyduysa
    // (kimden: "claude") tek seferlik araştırılır, her gün tekrar taranmaz (2026-12-14 patron şikâyeti).
    if ((is as { kimden?: string }).kimden === "claude") continue;
    liste.push({
      id: `tk-${is.id}`,
      baslik: kisaBaslik(String(is.konu)),
      konu: String(is.konu).replace(/\s+/g, " ").trim().slice(0, 900),
      kaynak: is.id,
      aktif: true,
      eklendi: new Date().toISOString(),
    });
  }
  const aday = liste
    .filter((x) => x.aktif !== false)
    .sort((a, b) => (a.son_tur ?? "").localeCompare(b.son_tur ?? ""))[0];
  if (!aday) {
    yaz(liste);
    console.log("Takip: aktif konu yok");
    return;
  }
  // Her konu günde bir kez: en eskisi de son 20 saatte tarandıysa bu saat boş geç (kotayı yemesin)
  if (aday.son_tur && Date.now() - new Date(aday.son_tur).getTime() < 20 * 3600 * 1000) {
    yaz(liste);
    console.log("Takip: bütün konular bugün tarandı");
    return;
  }
  aday.son_tur = new Date().toISOString();
  yaz(liste);
  console.log(`Takip turu: ${aday.baslik}`);

  const r = spawnSync("npm", ["run", "-s", "ts", "--", "scripts/cron-ilham.ts", aday.konu], {
    encoding: "utf8",
    timeout: 45 * 60 * 1000,
    env: { ...process.env, ILHAM_TAKIP: "1", ILHAM_TAKIP_BASLIK: aday.baslik },
  });
  const cikti = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  console.log(cikti.slice(-600));

  // Tur sırasında dosya değişmiş olabilir: yeniden oku, yalnız bu kaydı güncelle
  const son = existsSync(DOSYA) ? oku() : liste;
  const x = son.find((y) => y.id === aday.id);
  if (x) {
    const m = cikti.match(/(\d+) yeni fikir/);
    const atlandi = /tur atlandı|beklemede/.test(cikti);
    if (atlandi) x.son_tur = aday.son_tur && x.son_tur === aday.son_tur ? undefined : x.son_tur; // kota beklemesinde sırasını kaybetmesin
    x.tur_sayisi = (x.tur_sayisi ?? 0) + (atlandi ? 0 : 1);
    x.son_adet = m ? Number(m[1]) : 0;
    x.toplam_adet = (x.toplam_adet ?? 0) + (m ? Number(m[1]) : 0);
    x.son_hata = r.status === 0 || m ? undefined : cikti.slice(-200);
    yaz(son);
  }
}

main().then(
  () => process.exit(),
  (e) => {
    console.error(e);
    process.exit(1);
  }
);
