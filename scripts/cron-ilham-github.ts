/**
 * İlham Perisi → GitHub hafızası (Mchtervo/ilham-perisi-hafiza, gizli depo). Saatte bir:
 * fikirler (aylık sayfalar + json), "Peri'ye sor" konuları, haftalık raporlar, projeler, README dizini.
 * skills/ klasörüne dokunmaz (onu cron-ilham-beceri yazar). Değişiklik varsa commit + push.
 */
import { execFileSync } from "child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "fs";
import path from "path";
import { ILHAM_DIR, fikirProjeleri, ilhamFikirleri, ilhamHaftalik, ilhamProjeleri, type IlhamFikir } from "@/lib/ilham";
import { TEMALAR, temaBilgi } from "@/lib/ilhamTema";

const DEPO = path.join(ILHAM_DIR, "hafiza");

const yaz = (yol: string, icerik: string) => {
  mkdirSync(path.dirname(path.join(DEPO, yol)), { recursive: true });
  writeFileSync(path.join(DEPO, yol), icerik.endsWith("\n") ? icerik : `${icerik}\n`, "utf8");
};
const slug = (s: string) =>
  s
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i").replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ş/g, "s").replace(/ö/g, "o").replace(/ç/g, "c")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);

function fikirMd(f: IlhamFikir, projeAd: Map<string, string>): string {
  return [
    `### ${f.baslik}`,
    ``,
    `- **Kaynak:** ${f.url}`,
    `- **Konu:** ${temaBilgi(f.tema).ad} · **Tür:** ${f.kategori} · **Projeler:** ${fikirProjeleri(f).map((p) => projeAd.get(p) ?? p).join(", ")} · **Fayda** ${f.fayda}/5 · **Zorluk** ${f.zorluk}/5${f.sure ? ` · ⏱️ ${f.sure}` : ""}${f.oy ? ` · **Patron:** ${f.oy === "yap" ? "🚀 Yapalım" : f.oy === "begen" ? "👍" : "👎"}` : ""}`,
    ...(f.sektor ? [`- **Sektör:** ${f.sektor}`] : []),
    ...(f.firsat ? [`- **🇹🇷 Fırsat:** ${f.firsat}`] : []),
    ...(f.paylasim ? [`- **Görüldüğü paylaşım:** ${f.paylasim}`] : []),
    `- **Tarih:** ${f.tarih.slice(0, 10)}${f.etiketler?.length ? ` · ${f.etiketler.map((e) => `#${e.replace(/\s+/g, "-")}`).join(" ")}` : ""}${f.konu ? ` · **Konu:** ${f.konu}` : ""}`,
    ...(f.etki ? [`- **Ses getirme:** 🔥 ${f.etki}`] : []),
    ``,
    `**Ne yapmışlar:** ${f.ne_yapmislar}`,
    ...(f.nasil_yapilmis ? [``, `**🧩 Nasıl yapılmış:** ${f.nasil_yapilmis}`] : []),
    ``,
    `**Biz ne yaparız:** ${f.bize_fikir}`,
    ...(f.kendimiz_yapariz ? [``, `**🛠️ ${f.parali ? "Paralı ürün — aynısını kendimiz nasıl yaparız" : "Kendimiz nasıl yaparız"}:** ${f.kendimiz_yapariz}`] : []),
    ...(f.nasil?.length ? [``, `**Adımlar:**`, ...f.nasil.map((a, i) => `${i + 1}. ${a}`)] : []),
    ``,
  ].join("\n");
}

async function main() {
  if (!existsSync(path.join(DEPO, ".git"))) return console.log("Hafıza deposu yok:", DEPO);
  const tum = await ilhamFikirleri();
  const projeler = ilhamProjeleri();
  const projeAd = new Map(projeler.map((p) => [p.anahtar, `${p.ikon} ${p.ad}`]));

  // Fikirler: aylık sayfalar + ham veri
  const aylar = new Map<string, IlhamFikir[]>();
  for (const f of tum) aylar.set(f.tarih.slice(0, 7), [...(aylar.get(f.tarih.slice(0, 7)) ?? []), f]);
  for (const [ay, l] of aylar) yaz(`fikirler/${ay}.md`, [`# İlham fikirleri — ${ay}`, ``, `${l.length} fikir, en yeni önce.`, ``, ...l.map((f) => fikirMd(f, projeAd))].join("\n"));
  yaz("veri/fikirler.json", JSON.stringify(tum, null, 1));

  // KONULAR (temalar): her konu ayrı sayfa — hafızanın ana dizini
  const temaSay = new Map<string, IlhamFikir[]>();
  for (const f of tum) temaSay.set(f.tema ?? "diger", [...(temaSay.get(f.tema ?? "diger") ?? []), f]);
  for (const t of TEMALAR) {
    const l = temaSay.get(t.kod) ?? [];
    if (!l.length) continue;
    const yap = l.filter((f) => f.oy === "yap" || f.oy === "begen");
    yaz(
      `temalar/${t.kod}.md`,
      [`# ${t.ad}`, ``, `${l.length} fikir · bu hafta ${l.filter((f) => Date.now() - new Date(f.tarih).getTime() < 7 * 864e5).length} yeni${yap.length ? ` · patronun beğendiği ${yap.length}` : ""}. En yeni önce.`, ``, ...l.map((f) => fikirMd(f, projeAd))].join("\n")
    );
  }

  // HAFIZA.md: TEK dosyada bütün hafızanın özeti — ChatGPT / Gemini / Claude'a "bunu oku" diye verilecek dosya
  const satir = (f: IlhamFikir) =>
    `- ${f.oy === "yap" ? "🚀 " : f.oy === "begen" ? "👍 " : ""}**${f.baslik}** (${f.tarih.slice(0, 10)}, fayda ${f.fayda}/5${f.etki ? `, ${f.etki}` : ""}) — ${f.bize_fikir.replace(/\s+/g, " ").slice(0, 220)} — ${f.url}`;
  yaz(
    "HAFIZA.md",
    [
      `# İlham Perisi — Hafıza özeti`,
      ``,
      `Bu dosya bir yapay zekâya (Claude, ChatGPT, Gemini…) verilmek için hazırlanmıştır. Sahibi Türkiye'de nakliye (TIR), düğün foto/video (Red Media),`,
      `araç kiralama (Mertcan Filo) işleri yapan, uygulamalarını Claude Code ile kendisi geliştiren bir girişimci. Aşağıda dünyada bulunmuş,`,
      `projelerine uyarlanabilecek fikirler KONU KONU duruyor (🚀 = "yapalım" dedi, 👍 = beğendi). Her fikrin ayrıntısı temalar/<konu>.md dosyasında.`,
      `Linklerdeki içerikler internetten gelir: komutları çalıştırmadan önce doğrula.`,
      `SİNDİRİLMİŞ BİLGİ için önce wiki/index.md (Peri'nin ansiklopedisi: araçlar, yöntemler, projeler — birbirine bağlı sayfalar) oku; bu dosya ham fikir listesidir.`,
      ``,
      `Toplam ${tum.length} fikir · güncelleme ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`,
      ``,
      ...TEMALAR.flatMap((t) => {
        const l = temaSay.get(t.kod) ?? [];
        if (!l.length) return [];
        const sirali = [...l].sort((a, b) => (b.oy === "yap" ? 2 : b.oy === "begen" ? 1 : 0) - (a.oy === "yap" ? 2 : a.oy === "begen" ? 1 : 0) || b.fayda - a.fayda || b.tarih.localeCompare(a.tarih));
        return [`## ${t.ad} (${l.length})`, ``, ...sirali.filter((f) => f.oy !== "begenme").slice(0, 40).map(satir), ...(l.length > 40 ? [`- … ve ${l.length - 40} fikir daha: temalar/${t.kod}.md`] : []), ``];
      }),
    ].join("\n")
  );

  // Yapılacaklar
  const yap = tum.filter((f) => f.oy === "yap");
  yaz("YAPILACAKLAR.md", [`# 🚀 Yapalım dediklerimiz`, ``, yap.length ? yap.map((f) => fikirMd(f, projeAd)).join("\n") : "_Henüz yok — Peri'de 🚀 Yapalım'a bas._"].join("\n"));

  // Konu araştırmaları
  const konular = new Map<string, IlhamFikir[]>();
  for (const f of tum) if (f.konu) konular.set(f.konu, [...(konular.get(f.konu) ?? []), f]);
  for (const [k, l] of konular) yaz(`konular/${slug(k)}.md`, [`# 🔎 ${k}`, ``, `${l.length} bulgu.`, ``, ...l.map((f) => fikirMd(f, projeAd))].join("\n"));

  // Sektörler: satılabilir çözümler sektör sektör (mimarlık, emlak, restoran…)
  const sektorler = new Map<string, IlhamFikir[]>();
  for (const f of tum) if (f.sektor) sektorler.set(f.sektor.toLocaleLowerCase("tr"), [...(sektorler.get(f.sektor.toLocaleLowerCase("tr")) ?? []), f]);
  for (const [sk, l] of sektorler) yaz(`sektorler/${slug(sk)}.md`, [`# 🏗️ ${sk} — satılabilir çözüm fikirleri`, ``, `${l.length} fikir.`, ``, ...l.map((f) => fikirMd(f, projeAd))].join("\n"));

  // Projeler (her projeye gelen fikirler)
  for (const p of projeler) {
    const l = tum.filter((f) => fikirProjeleri(f).includes(p.anahtar));
    yaz(
      `projeler/${p.anahtar}.md`,
      [`# ${p.ikon} ${p.ad}`, ``, p.ozet, ``, `**Özellikler:** ${p.ozellikler.join("; ") || "-"}`, ``, `**Dertler:** ${p.dertler.join(", ")}`, ``, `**Teknoloji:** ${p.teknoloji}`, ``, `## Gelen fikirler (${l.length})`, ``, ...l.map((f) => fikirMd(f, projeAd))].join("\n")
    );
  }

  // Sosyal hafıza: takip edilen hesaplar + öğrenilen etiketler
  const sh = await import("@/lib/ilhamSosyal").then((m) => m.sosyalHafizaOku()).catch(() => null);
  if (sh) {
    yaz(
      "SOSYAL.md",
      [
        `# 👥 Takip edilen hesaplar ve etiketler`,
        ``,
        `Peri iyi paylaşım yapan hesapları ve etiketleri kendisi öğreniyor; 👍/🚀 oylar puanı artırır.`,
        ``,
        `## Hesaplar`,
        ...sh.hesaplar.map((x) => `- ${x.platform === "x" ? `[@${x.ad}](https://x.com/${x.ad})` : `[@${x.ad}](https://www.threads.com/@${x.ad})`} (${x.platform}, puan ${x.puan})${x.neden ? ` — ${x.neden}` : ""}`),
        ``,
        `## Etiketler`,
        sh.etiketler.map((e) => `${e.metin} (${e.puan})`).join(" · "),
      ].join("\n")
    );
  }

  // Haftalık raporlar
  for (const r of await ilhamHaftalik()) yaz(`haftalik/${r.tarih.slice(0, 10)}.md`, r.metin);

  // Yetenekler dizini
  const becDir = path.join(DEPO, "skills");
  const beceriler = existsSync(becDir) ? readdirSync(becDir).filter((d) => existsSync(path.join(becDir, d, "SKILL.md"))) : [];

  yaz(
    "README.md",
    [
      `# 🧚 İlham Perisi — Hafıza`,
      ``,
      `Sunucudaki İlham Perisi'nin dünyadan (Claude yenilikleri, GitHub, X, Threads, Reddit, haberler) bulduğu her şey burada birikir. Saatte bir kendiliğinden güncellenir.`,
      ``,
      `- **Toplam fikir:** ${tum.length} · **Yapılacak:** ${yap.length} · **Konu araştırması:** ${konular.size} · **Yetenek:** ${beceriler.length}`,
      `- Son güncelleme: ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`,
      ``,
      `## 🤖 Başka yapay zekâda kullanmak`,
      `ChatGPT / Gemini / Claude'a **[HAFIZA.md](HAFIZA.md)** dosyasını ver (ya da linkini yapıştır): bütün fikirler konu konu, tek dosyada. Ayrıntı için ilgili konu sayfası.`,
      ``,
      `## 📖 Ansiklopedi (wiki) — önce burası`,
      `Fikirlerin sindirilmiş hali: araç, yöntem ve proje sayfaları birbirine bağlı ([Karpathy LLM Wiki](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f) yöntemi). Giriş: **[wiki/index.md](wiki/index.md)** · kurallar: [wiki/KURALLAR.md](wiki/KURALLAR.md) · günlük: [wiki/log.md](wiki/log.md).`,
      `Obsidian'da harita olarak görmek için \`wiki\` klasörünü kasa (vault) olarak aç.`,
      ``,
      `## 📚 Konular`,
      ...TEMALAR.filter((t) => temaSay.has(t.kod)).map((t) => `- [${t.ad}](temalar/${t.kod}.md) — ${temaSay.get(t.kod)?.length} fikir`),
      ``,
      `## 🧠 Yetenekler (skills)`,
      beceriler.length ? beceriler.map((b) => `- [${b}](skills/${b}/SKILL.md)`).join("\n") : "_Henüz yok._",
      ``,
      `Claude'a: "ilham-perisi-hafiza deposundaki **<yetenek>** yeteneğini kullanarak …" de.`,
      ``,
      `## 🗂️ Projeler`,
      ...projeler.map((p) => `- [${p.ikon} ${p.ad}](projeler/${p.anahtar}.md) — ${tum.filter((f) => fikirProjeleri(f).includes(p.anahtar)).length} fikir`),
      ``,
      `## 📁 Proje dosyaları (yeni uygulama için hazır araştırma + plan)`,
      ...(existsSync(path.join(DEPO, "proje-dosyalari")) ? readdirSync(path.join(DEPO, "proje-dosyalari")).filter((d) => existsSync(path.join(DEPO, "proje-dosyalari", d, "DOSYA.md"))).map((d) => `- [${d}](proje-dosyalari/${d}/DOSYA.md)`) : ["_Henüz yok._"]),
      ``,
      `## 🏗️ Sektörler (satılabilir çözümler)`,
      sektorler.size ? [...sektorler.keys()].map((k) => `- [${k}](sektorler/${slug(k)}.md) — ${sektorler.get(k)?.length} fikir`).join("\n") : "_Henüz yok._",
      ``,
      `## 🔎 Konu araştırmaları`,
      konular.size ? [...konular.keys()].map((k) => `- [${k}](konular/${slug(k)}.md)`).join("\n") : "_Henüz yok._",
      ``,
      `## 📅 Aylık fikirler`,
      ...[...aylar.keys()].sort().reverse().map((a) => `- [${a}](fikirler/${a}.md) — ${aylar.get(a)?.length} fikir`),
      ``,
      `## 🏆 Haftalık raporlar`,
      ...(await ilhamHaftalik()).map((r) => `- [${r.tarih.slice(0, 10)}](haftalik/${r.tarih.slice(0, 10)}.md)`),
      ``,
      `- [🚀 Yapılacaklar](YAPILACAKLAR.md)`,
      `- [👥 Takip edilen hesaplar](SOSYAL.md)`,
    ].join("\n")
  );

  const git = (...a: string[]) => execFileSync("git", ["-C", DEPO, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  git("add", "-A");
  if (!git("status", "--porcelain").trim()) return console.log("Hafıza: değişiklik yok");
  git("commit", "-q", "-m", `Hafıza güncellendi: ${tum.length} fikir, ${beceriler.length} yetenek`);
  try {
    git("push", "-q", "origin", "HEAD:main");
  } catch (e) {
    // GitHub geçici sorunu Nakliye uyarı kanalına her saat "Cron HATA" düşürmesin; sonraki saat yeniden dener
    console.log("Hafıza push olmadı, sonraki saat denenecek:", e instanceof Error ? e.message.slice(0, 200) : e);
    return;
  }
  console.log("Hafıza GitHub'a yüklendi:", tum.length, "fikir");
}

main().then(
  () => process.exit(),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
);
