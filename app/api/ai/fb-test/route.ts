import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { aktifBaglam } from "@/lib/baglam";
import { prisma } from "@/lib/prisma";
import { fbDurumOku } from "@/lib/kaynaklar/facebook";

const execFileAsync = promisify(execFile);

export const dynamic = "force-dynamic";
export const maxDuration = 150;

const CIKTI_ETIKET = "__FB_TEST_JSON__";
const FB_TARAMA_DURUM_ANAHTAR = "fb_canli_tarama_durum";

/** Canlı 10 grup taramasının anlık ilerlemesini döner. */
export async function GET() {
  if ((await aktifBaglam()).rol !== "admin") {
    return Response.json({ hata: "Yetki yok." }, { status: 403 });
  }
  const kayit = await prisma.ayar.findUnique({ where: { anahtar: FB_TARAMA_DURUM_ANAHTAR } });
  if (!kayit?.deger) return Response.json({ durum: "bos" });
  try {
    const parsed = JSON.parse(kayit.deger) as {
      durum: string;
      mesaj: string;
      yeniIlan?: number;
      guncellemeMs?: number;
    };
    // 6 dakikadan eski "calisiyor" kalmışsa takılı sayma
    if (
      parsed.durum === "calisiyor" &&
      parsed.guncellemeMs &&
      Date.now() - parsed.guncellemeMs > 6 * 60 * 1000
    ) {
      return Response.json({ durum: "hata", mesaj: "Önceki tarama zaman aşımına uğradı, tekrar başlatabilirsin." });
    }
    return Response.json(parsed);
  } catch {
    return Response.json({ durum: "bos" });
  }
}

/**
 * Yönetici için tek tıkla canlı Facebook testi veya `?tam=1` ile 10 grupluk arka plan yük taraması.
 */
export async function POST(request: Request) {
  if ((await aktifBaglam()).rol !== "admin") {
    return Response.json({ hata: "Yetki yok." }, { status: 403 });
  }

  const durum = fbDurumOku();
  if (!durum.tarayiciKurulu) {
    return Response.json({ hata: "Sunucu tarayıcısı kurulu değil." }, { status: 400 });
  }
  if (!durum.oturumKayitli) {
    return Response.json(
      { hata: "Facebook oturumu kayıtlı değil. Önce yedek hesabın çerezini yapıştırıp kaydet." },
      { status: 400 }
    );
  }

  const altEnv = { ...process.env };
  delete altEnv.NEXT_RUNTIME;
  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
  const url = new URL(request.url);

  if (url.searchParams.get("tam") === "1") {
    const baslangic = JSON.stringify({
      durum: "calisiyor",
      mesaj: "10 Facebook yük grubu için arka plan taraması başlatıldı...",
      guncellemeMs: Date.now(),
    });
    await prisma.ayar.upsert({
      where: { anahtar: FB_TARAMA_DURUM_ANAHTAR },
      create: { anahtar: FB_TARAMA_DURUM_ANAHTAR, deger: baslangic },
      update: { deger: baslangic },
    });

    const cocuk = spawn(npmCmd, ["run", "ts", "--", "scripts/fb-canli-test.ts", "--tam"], {
      cwd: process.cwd(),
      env: altEnv,
      detached: true,
      stdio: "ignore",
    });
    cocuk.on("error", (err) => {
      console.error("[fb-test] arka plan taraması başlatılamadı:", err);
      const hataJson = JSON.stringify({
        durum: "hata",
        mesaj: "Arka plan tarayıcı süreci başlatılamadı.",
        guncellemeMs: Date.now(),
      });
      void prisma.ayar
        .upsert({
          where: { anahtar: FB_TARAMA_DURUM_ANAHTAR },
          create: { anahtar: FB_TARAMA_DURUM_ANAHTAR, deger: hataJson },
          update: { deger: hataJson },
        })
        .catch(() => null);
    });
    cocuk.unref();

    return Response.json({ basladi: true });
  }

  try {
    const { stdout, stderr } = await execFileAsync(
      npmCmd,
      ["run", "ts", "--", "scripts/fb-canli-test.ts"],
      {
        cwd: process.cwd(),
        env: altEnv,
        timeout: 130_000,
        maxBuffer: 4 * 1024 * 1024,
      }
    );

    const birlesik = `${stdout}\n${stderr}`;
    const satir = birlesik
      .split(/\r?\n/)
      .reverse()
      .find((s) => s.includes(CIKTI_ETIKET));

    if (satir) {
      const jsonKismi = satir.slice(satir.indexOf(CIKTI_ETIKET) + CIKTI_ETIKET.length);
      const sonuc = JSON.parse(jsonKismi) as { ok: boolean; mesaj?: string; hata?: string };
      if (!sonuc.ok) {
        return Response.json({ hata: sonuc.hata || "Test başarısız oldu." }, { status: 400 });
      }
      return Response.json({ ok: true, mesaj: sonuc.mesaj || "Test başarılı." });
    }

    return Response.json(
      { hata: `Test çıktısı okunamadı: ${birlesik.trim().slice(-240)}` },
      { status: 500 }
    );
  } catch (e) {
    const err = e as { message?: string; stderr?: string; stdout?: string; killed?: boolean };
    if (err?.killed) {
      return Response.json(
        { hata: "Test işlemi süre sınırını aştı; arka plan okuyucu normal şekilde devam ediyor." },
        { status: 500 }
      );
    }
    const detay = `${err?.stderr || ""}\n${err?.stdout || ""}`.trim().slice(-240);
    const mesaj = detay || err?.message || "Facebook testi zaman aşımına uğradı.";
    return Response.json({ hata: mesaj.slice(0, 280) }, { status: 500 });
  }
}
