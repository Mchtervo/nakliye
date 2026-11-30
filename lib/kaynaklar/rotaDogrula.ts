/**
 * Rota doğrulama: çıkış + varış aynı satırda olmalı.
 * Farklı satırlardan "Kırıkkale + Bolu" birleştirmeyi keser.
 */
import { ilBul, illeriBul, sadelestir } from "@/lib/iller";
import {
  cokluYuklemeBasligiMi,
  indirmeIfadesiVarMi,
  rotaSatiriMi,
  satirlaraBol,
  yuklemeIfadesiVarMi,
} from "@/lib/kaynaklar/onFiltre";

const KACIS = /[.*+?^${}()|[\]\\]/g;

function tekYerSatirda(yer: string, satir: string): boolean {
  const sadeYer = sadelestir(yer);
  const sadeSatir = sadelestir(satir);
  if (!sadeYer || !sadeSatir) return false;
  if (new RegExp(`(^|\\s)${sadeYer.replace(KACIS, "\\$&")}`).test(sadeSatir)) {
    return true;
  }
  const il = ilBul(yer);
  return il !== null && illeriBul(satir).includes(il);
}

function yerSatirda(yer: string, satir: string): boolean {
  if (tekYerSatirda(yer, satir)) return true;
  if (/[+/&]/.test(yer)) {
    const parcalar = yer
      .split(/[+/&]+/)
      .map((p) => p.trim())
      .filter(Boolean);
    return parcalar.length > 0 && parcalar.every((p) => tekYerSatirda(p, satir));
  }
  return false;
}

/**
 * Çıkış ve varış aynı satırda geçiyor mu?
 * Ortak çıkış listeleri ("ANKARA'DAN:" + "BOLU 900") için istisna:
 * varış satırında tek il vardır, çıkış yalnızca bağlam satırındadır.
 */
export function rotaAyniSatirdaMi(
  nereden: string | null,
  nereye: string | null,
  hamMetin: string
): boolean {
  if (!nereden || !nereye) return false;

  // "---" çizgileriyle ayrılmış çok kartlı mesajlarda bir kutunun YÜKLEME iliyle
  // başka kutunun BOŞALTMA ilinin karıştırılmasını kesin olarak engelle!
  const bloklar = hamMetin
    .split(/\n\s*(?:[-_=]{4,})\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);
  if (bloklar.length >= 2) {
    return bloklar.some((blok) => yerSatirda(nereden, blok) && yerSatirda(nereye, blok));
  }

  const satirlar = satirlaraBol(hamMetin);
  if (satirlar.length === 0) {
    return yerSatirda(nereden, hamMetin) && yerSatirda(nereye, hamMetin);
  }

  for (const satir of satirlar) {
    // "GEBZE+TUZLA YÜKLEME" veya "TUZLA+ŞEKERPINAR YÜKLER" satırı kendi içinde Gebze→Tuzla rotası DEĞİLDİR!
    if (cokluYuklemeBasligiMi(satir)) continue;
    if (yerSatirda(nereden, satir) && yerSatirda(nereye, satir)) {
      return true;
    }
  }

  // "Esenyurt ➡" + sonraki satır "Aksaray tır" — ok satır sonunda kırılmış
  for (let i = 0; i < satirlar.length - 1; i++) {
    const a = satirlar[i];
    const b = satirlar[i + 1];
    if (!/[→➡➜▶️►]\s*$/.test(a.trim())) continue;
    if (yerSatirda(nereden, a) && yerSatirda(nereye, b)) return true;
  }

  // "GEBZE+TUZLA YÜKLEME" başlığı + alt satırda "ÇORUM KAPALI TIR" / "AKSARAY+MERSİN KAPALI TIR":
  // varış satırı kendisinden önceki EN YAKIN il içeren yükleme başlığına aittir ("BU GÜN YÜKLEME" gibi ilsiz satırlar atlanır).
  for (let j = 0; j < satirlar.length; j++) {
    if (cokluYuklemeBasligiMi(satirlar[j])) continue;
    if (!yerSatirda(nereye, satirlar[j])) continue;
    let ustteBulundu = false;
    for (let k = j - 1; k >= 0; k--) {
      if (!yuklemeIfadesiVarMi(satirlar[k])) continue;
      if (illeriBul(satirlar[k]).length === 0) continue;
      ustteBulundu = true;
      if (yerSatirda(nereden, satirlar[k])) return true;
      break;
    }
    // Üstte il içeren yükleme başlığı yoksa ve satır açıkça "İNDİRİR / BOŞALTIR" diyorsa alttaki yükleme satırına bak (chatbridge vb.)
    if (!ustteBulundu && indirmeIfadesiVarMi(satirlar[j])) {
      for (let k = j + 1; k < satirlar.length; k++) {
        if (!yuklemeIfadesiVarMi(satirlar[k]) || illeriBul(satirlar[k]).length === 0) continue;
        if (yerSatirda(nereden, satirlar[k])) return true;
      }
    }
  }

  // Ortak çıkış: bağlamda çıkış, rota satırında yalnızca varış (çoklu boşaltma "AKSARAY+MERSİN" dahil)
  const baglam = satirlar.filter((s) => !rotaSatiriMi(s)).join("\n");
  const cIller = new Set(illeriBul(nereden));
  const vIller = new Set(illeriBul(nereye));
  const cIl = ilBul(nereden);
  const vIl = ilBul(nereye);
  if (!cIl || !vIl || (cIller.size === 1 && vIller.size === 1 && cIl === vIl)) return false;
  if (!yerSatirda(nereden, baglam) && ![...cIller].some((il) => illeriBul(baglam).includes(il))) {
    return false;
  }

  for (const satir of satirlar) {
    if (!rotaSatiriMi(satir)) continue;
    if (!yerSatirda(nereye, satir) && !illeriBul(satir).includes(vIl)) {
      continue;
    }
    if (yerSatirda(nereden, satir) || illeriBul(satir).includes(cIl)) {
      return true;
    }
    const baska = illeriBul(satir).filter((il) => !vIller.has(il) && !cIller.has(il));
    if (baska.length === 0) return true;
  }

  return false;
}

/** Rota satırını bul (fiyat / araç kontrolü için). */
/** Mesajdaki rota (güzergâh) satırı sayısı: 1'den fazlaysa mesaj bir yük listesidir. */
export function rotaSatirSayisi(hamMetin: string): number {
  return satirlaraBol(hamMetin).filter((s) => rotaSatiriMi(s)).length;
}

export function rotaSatiriniBul(
  nereden: string | null,
  nereye: string | null,
  hamMetin: string
): string | null {
  if (!nereden || !nereye) return null;
  const satirlar = satirlaraBol(hamMetin);
  for (const satir of satirlar) {
    if (yerSatirda(nereden, satir) && yerSatirda(nereye, satir)) return satir;
  }
  const sadeNereye = sadelestir(nereye);
  if (sadeNereye) {
    const reNereye = new RegExp(`(^|\\s)${sadeNereye.replace(KACIS, "\\$&")}`);
    // 1. geçiş: varış ilçe/semt adının birebir geçtiği rota satırı (örn. "Tuzla" varken üstteki "Esenyurt" satırını seçmesin!)
    for (const satir of satirlar) {
      if (!rotaSatiriMi(satir)) continue;
      if (reNereye.test(sadelestir(satir))) return satir;
    }
  }
  // 2. geçiş: yalnız varış il düzeyinde eşleşen rota satırı
  const vIl = ilBul(nereye);
  if (vIl) {
    for (const satir of satirlar) {
      if (!rotaSatiriMi(satir)) continue;
      if (illeriBul(satir).includes(vIl)) return satir;
    }
  }
  return null;
}
