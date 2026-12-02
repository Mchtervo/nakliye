/**
 * Claude'un "beyni": İlham Perisi hafızasında arama (komut satırı).
 *   npm run -s ts -- scripts/ilham-ara.ts whatsapp video     → eşleşen fikirler (yapılacaklar önce)
 *   npm run -s ts -- scripts/ilham-ara.ts                    → son 15 + yapılacaklar
 */
import { fikirProjeleri, ilhamFikirleri } from "@/lib/ilham";

async function main() {
  const kelimeler = process.argv.slice(2).map((k) => k.toLocaleLowerCase("tr")).filter(Boolean);
  const tum = await ilhamFikirleri();
  const metin = (f: (typeof tum)[number]) =>
    [f.baslik, f.ne_yapmislar, f.bize_fikir, f.url, ...(f.etiketler ?? []), f.konu ?? "", ...fikirProjeleri(f)].join(" ").toLocaleLowerCase("tr");
  const puan = (f: (typeof tum)[number]) => kelimeler.filter((k) => metin(f).includes(k)).length;
  const l = kelimeler.length
    ? tum.filter((f) => puan(f) > 0).sort((a, b) => puan(b) - puan(a) || (b.oy === "yap" ? 1 : 0) - (a.oy === "yap" ? 1 : 0) || b.fayda - a.fayda)
    : [...tum.filter((f) => f.oy === "yap"), ...tum.slice(0, 15)];
  console.log(`İlham Perisi: ${tum.length} fikir, eşleşen ${l.length}\n`);
  for (const f of l.slice(0, 25)) {
    console.log(`■ ${f.baslik}${f.oy ? `  [${f.oy}]` : ""}  (fayda ${f.fayda}, zorluk ${f.zorluk}, ${fikirProjeleri(f).join("/")})`);
    console.log(`  ${f.url}`);
    console.log(`  Ne: ${f.ne_yapmislar.slice(0, 280)}`);
    console.log(`  Biz: ${f.bize_fikir.slice(0, 280)}`);
    if (f.nasil?.length) console.log(`  Adımlar: ${f.nasil.join(" → ").slice(0, 300)}`);
    console.log("");
  }
}

main().then(() => process.exit());
