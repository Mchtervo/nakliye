import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { aktifBaglam } from "@/lib/baglam";
import { fbDurumOku } from "@/lib/kaynaklar/facebook";

const execFileAsync = promisify(execFile);

export const dynamic = "force-dynamic";
export const maxDuration = 150;

const CIKTI_ETIKET = "__FB_TEST_JSON__";

/**
 * Yönetici için tek tıkla canlı Facebook bağlantı + grup okuma testi.
 * Playwright'ı ayrı Node sürecinde (scripts/fb-canli-test.ts) çalıştırır.
 */
export async function POST() {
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

  try {
    const altEnv = { ...process.env };
    delete altEnv.NEXT_RUNTIME;
    const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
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
