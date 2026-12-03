/**
 * Claude'un "beyni": İlham Perisi hafızasında arama (komut satırı).
 *   npm run -s ts -- scripts/ilham-ara.ts whatsapp video     → eşleşen fikirler (yapılacaklar önce)
 *   npm run -s ts -- scripts/ilham-ara.ts                    → son 15 + yapılacaklar
 *   seçenekler: --gun 7 (son 7 gün) --proje viral (o projeye yarayan) --vitrin (yapılmış işler) --adet 40
 */
import { fikirProjeleri, ilhamFikirleri } from "@/lib/ilham";

async function main() {
  const arg = process.argv.slice(2);
  const sec = (ad: string) => { const i = arg.indexOf(ad); return i >= 0 ? arg.splice(i, 2)[1] : undefined; };
  const gun = Number(sec("--gun") || 0);
  const proje = sec("--proje");
  const adet = Number(sec("--adet") || 25);
  const vi = arg.indexOf("--vitrin");
  const vitrin = vi >= 0 && arg.splice(vi, 1).length > 0;
  const kelimeler = arg.map((k) => k.toLocaleLowerCase("tr")).filter(Boolean);
  const tum = (await ilhamFikirleri()).filter(
    (f) =>
      (!gun || Date.now() - new Date(f.tarih).getTime() < gun * 864e5) &&
      (!proje || fikirProjeleri(f).includes(proje)) &&
      (!vitrin || (f.etiketler ?? []).some((e) => /vitrin/i.test(e)))
  );
  const metin = (f: (typeof tum)[number]) =>
    [f.baslik, f.ne_yapmislar, f.bize_fikir, f.url, ...(f.etiketler ?? []), f.konu ?? "", ...fikirProjeleri(f)].join(" ").toLocaleLowerCase("tr");
  const puan = (f: (typeof tum)[number]) => kelimeler.filter((k) => metin(f).includes(k)).length;
  const l = kelimeler.length
    ? tum.filter((f) => puan(f) > 0).sort((a, b) => puan(b) - puan(a) || (b.oy === "yap" ? 1 : 0) - (a.oy === "yap" ? 1 : 0) || b.fayda - a.fayda)
    : gun || proje || vitrin
      ? [...tum].sort((a, b) => b.fayda - a.fayda)
      : [...tum.filter((f) => f.oy === "yap"), ...tum.slice(0, 15)];
  console.log(`İlham Perisi: ${tum.length} fikir, eşleşen ${l.length}\n`);
  for (const f of l.slice(0, adet)) {
    console.log(`■ ${f.tarih.slice(0, 10)} ${f.baslik}${f.oy ? `  [${f.oy}]` : ""}  (fayda ${f.fayda}, zorluk ${f.zorluk}, ${fikirProjeleri(f).join("/")})`);
    console.log(`  ${f.url}`);
    console.log(`  Ne: ${f.ne_yapmislar.slice(0, 280)}`);
    console.log(`  Biz: ${f.bize_fikir.slice(0, 280)}`);
    if (f.nasil?.length) console.log(`  Adımlar: ${f.nasil.join(" → ").slice(0, 300)}`);
    console.log("");
  }
}

main().then(() => process.exit());
