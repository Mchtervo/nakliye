/** Peri nöbetçisinin dosyası (scripts/cron-ilham-nobet.ts yazar, hızlı tur ve panel okur). */
import { promises as fs } from "fs";
import path from "path";
import { ILHAM_DIR } from "@/lib/ilham";

export type NobetPaylasim = { url: string; platform: "x" | "threads" | "youtube"; yazar: string; metin: string; begeni: number; goruldu: string; zaman?: string };
export type Nobet = { gorulen: string[]; kuyruk: NobetPaylasim[]; tur: number; tetik?: string; son?: string; sonDurum?: string };

export const NOBET_DOSYA = () => path.join(ILHAM_DIR, "nobet.json");
export const NOBET_TETIK = () => path.join(ILHAM_DIR, "nobet-tetik");

export async function nobetOku(): Promise<Nobet | null> {
  try {
    return JSON.parse(await fs.readFile(NOBET_DOSYA(), "utf8")) as Nobet;
  } catch {
    return null;
  }
}

/** Hızlı tur incelediği paylaşımları kuyruktan düşer (nöbetçi bu arada yenilerini eklemiş olabilir). */
export async function nobetKuyruktanDus(urller: string[]) {
  const n = await nobetOku();
  if (!n) return;
  const sil = new Set(urller);
  n.kuyruk = n.kuyruk.filter((p) => !sil.has(p.url));
  const gecici = `${NOBET_DOSYA()}.tmp`;
  await fs.writeFile(gecici, JSON.stringify(n));
  await fs.rename(gecici, NOBET_DOSYA());
}
