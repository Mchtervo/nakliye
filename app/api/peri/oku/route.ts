import { timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { ILHAM_DIR, fikirProjeleri, ilhamFikirleri, ilhamProjeleri, projeDosyalari, projeDosyasiOku } from "@/lib/ilham";

export const dynamic = "force-dynamic";

/**
 * Peri'yi dışarıdan (masaüstü Claude / claude.ai yeteneği) SADECE OKUMA ucu. Düz metin döner.
 *   /api/peri/oku?k=<PERI_OKUMA_ANAHTARI>&ne=yardim
 * ne: index | sayfa (yol=araclar/x.md) | ara (q, gun, proje, vitrin=1, adet) | projeler | dosyalar | dosya (slug)
 */
function anahtarDogru(k: string | null): boolean {
  const asil = process.env.PERI_OKUMA_ANAHTARI ?? "";
  if (!k || asil.length < 24) return false;
  const a = Buffer.from(k);
  const b = Buffer.from(asil);
  return a.length === b.length && timingSafeEqual(a, b);
}

const metin = (s: string, durum = 200) =>
  new Response(s, { status: durum, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });

const YARDIM = `Peri okuma ucu. Parametreler (hepsine &k=ANAHTAR ekle):
ne=index                      wiki içindekiler
ne=sayfa&yol=araclar/x.md     wiki sayfası (araclar/, yontemler/, projeler/, log.md)
ne=ara&q=kelime&gun=7&proje=viral&vitrin=1&adet=30   ham fikirler (hepsi isteğe bağlı)
ne=projeler                   projelerimiz (anahtar, özellikler, dertler)
ne=dosyalar                   proje dosyaları listesi
ne=dosya&slug=x               proje dosyası (DOSYA.md)`;

export async function GET(req: Request) {
  const u = new URL(req.url);
  if (!anahtarDogru(u.searchParams.get("k"))) return metin("Yetki yok.", 403);
  const ne = u.searchParams.get("ne") || "yardim";
  const wiki = path.join(ILHAM_DIR, "hafiza", "wiki");

  if (ne === "index") return metin(readFileSync(path.join(wiki, "index.md"), "utf8"));

  if (ne === "sayfa") {
    const yol = u.searchParams.get("yol") || "";
    if (!/^(?:(?:araclar|yontemler|projeler)\/[a-z0-9-]{1,80}\.md|log\.md|index\.md)$/.test(yol)) return metin("Geçersiz yol.", 400);
    const tam = path.join(wiki, yol);
    return existsSync(tam) ? metin(readFileSync(tam, "utf8")) : metin("Sayfa yok.", 404);
  }

  if (ne === "ara") {
    const q = (u.searchParams.get("q") || "").toLocaleLowerCase("tr").split(/\s+/).filter(Boolean);
    const gun = Number(u.searchParams.get("gun") || 0);
    const proje = u.searchParams.get("proje");
    const vitrin = u.searchParams.get("vitrin") === "1";
    const adet = Math.min(Number(u.searchParams.get("adet") || 30), 100);
    const tum = (await ilhamFikirleri()).filter(
      (f) =>
        (!gun || Date.now() - new Date(f.tarih).getTime() < gun * 864e5) &&
        (!proje || fikirProjeleri(f).includes(proje)) &&
        (!vitrin || (f.etiketler ?? []).some((e) => /vitrin/i.test(e)))
    );
    const ic = (f: (typeof tum)[number]) =>
      [f.baslik, f.ne_yapmislar, f.bize_fikir, f.url, ...(f.etiketler ?? []), ...fikirProjeleri(f)].join(" ").toLocaleLowerCase("tr");
    const puan = (f: (typeof tum)[number]) => q.filter((k) => ic(f).includes(k)).length;
    const l = (q.length ? tum.filter((f) => puan(f) > 0) : tum).sort((a, b) => puan(b) - puan(a) || b.fayda - a.fayda);
    const satir = l.slice(0, adet).map((f) =>
      [
        `■ ${f.tarih.slice(0, 10)} ${f.baslik}${f.oy ? ` [${f.oy}]` : ""} (fayda ${f.fayda}, zorluk ${f.zorluk}, ${fikirProjeleri(f).join("/")})`,
        `  ${f.url}`,
        `  Ne: ${f.ne_yapmislar}`,
        `  Biz: ${f.bize_fikir}`,
        f.nasil?.length ? `  Adımlar: ${f.nasil.join(" → ")}` : "",
      ]
        .filter(Boolean)
        .join("\n")
    );
    return metin(`İlham Perisi: ${tum.length} fikir (süzgeçten geçen), eşleşen ${l.length}\n\n${satir.join("\n\n")}`);
  }

  if (ne === "projeler") return metin(JSON.stringify(ilhamProjeleri(), null, 1));
  if (ne === "dosyalar") return metin(projeDosyalari().map((d) => `${d.slug} — ${d.baslik} (${d.tarih.slice(0, 10)})`).join("\n"));
  if (ne === "dosya") {
    const d = projeDosyasiOku(u.searchParams.get("slug") || "");
    return d ? metin(d) : metin("Dosya yok.", 404);
  }
  return metin(YARDIM);
}
