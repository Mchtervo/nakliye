/**
 * Parça (parsiyel) yük: tırı doldurmayan küçük yük — "1 palet 500 kg",
 * "parça yük", "parsiyel", "6 metre yer". Şimdilik kayda alınmaz (ELENDI).
 *
 * Toplu mesajda yalnız o ilanın rota satırı taranır; tek rotalı mesajda
 * (palet/kg bilgisi çoğu zaman ayrı satırda) bütün metin taranır.
 */
import { illeriBul, sadelestir } from "@/lib/iller";
import { rotaSatiriniBul } from "@/lib/kaynaklar/rotaDogrula";

export const PARCA_YUK_ANAHTAR = "ai_parca_yuk_getir";

const PARCA = /\b(parca|parsiyel|parsiyal|kismi yuk)\b(?!\s*(olmaz|olmasin|yok|alinmaz|almiyoruz|kabul))/;
/** 1–15 palet (tam 13.60 tır ~33 Euro palet alır); "palet bası / palet üstü" birim ifadesi parça değildir */
const PALET = /\b([1-9]|1[0-5])\s*(adet\s*)?(palet(lik)?|plt)\b(?!\s*(basi|ustu|yukseklik))/;
const KG = /\b(\d{1,3}(?:[.,]\d{3})?|\d{2,5})\s*(kg|kilo)\b/g;
const YER = /\b\d{1,2}(?:[.,]\d+)?\s*(metre|mt|m)\s*(yer|bosluk)\b/;
/** "0-7 TON TENTE ARAÇ", "0-5 TON" gibi 13.60/tır/dorse belirtmeyen hafif araç tonaj aralıkları */
const KUCUK_TON_ARALIGI = /\b0\s+[1-8]\s+ton\b/;
const PARCA_TON = 3;
/** Bu tonajın üstü parça sayılmaz (listede başka satırın paleti karışmasın). */
const TAM_TON = 10;

function kucukKg(hamMetin: string): boolean {
  const kucuk = hamMetin.toLocaleLowerCase("tr-TR");
  // "24 500 kg" gibi boşluklu binlik yazımları birleştir; "1000 kg bigbag / çuval / palet" birim ağırlıklarını atla
  const duz = kucuk.replace(/(\b\d{1,2})\s+(\d{3}\s*(?:kg|kilo)\b)/g, "$1.$2");
  for (const m of duz.matchAll(KG)) {
    const sonrasi = duz.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 28);
    if (/^\s*(?:\/|\s)?\s*(?:adet|palet|big\s*bag|cuval|çuval|koli|varil|bidon|rulo|bag|bağ)/i.test(sonrasi)) {
      continue;
    }
    const kg = Number(m[1].replace(/[.,]/g, ""));
    if (kg > 0 && kg < 8000) return true;
  }
  return false;
}

function metinParcaMi(ham: string): boolean {
  const s = sadelestir(ham);
  if (/\bkomple\b/.test(s) && !PARCA.test(s) && !YER.test(s)) return false;
  const tirVar = /\b(tir|dorse|13 ?60|1360|14 ?60|1460)\b/.test(s);
  if (!tirVar && KUCUK_TON_ARALIGI.test(s)) return true;
  // kucukKg ham metinde çalışır: sadelestir("24.500 kg") -> "24 500 kg" yapıp "500 kg" sanıyordu!
  return PARCA.test(s) || PALET.test(s) || YER.test(s) || kucukKg(ham);
}

export function parcaYukMu(
  ilan: { yukTipi?: string | null; tonaj: number | null; nereden?: string | null; nereye?: string | null },
  hamMetin: string
): boolean {
  const s = sadelestir(hamMetin);
  // Tek ilanlık kısa mesajda açıkça "parça / 6 metre yer" yazıyorsa tonaj 10+ olsa da parçadır
  const acikParca = hamMetin.length < 500 && (PARCA.test(s) || YER.test(s));
  if (ilan.tonaj != null && ilan.tonaj >= TAM_TON && !acikParca) return false;
  const kompleTir =
    hamMetin.length < 500 &&
    /(13 ?60|1360|\btir\b|\bkomple\b)/.test(s) &&
    !PARCA.test(s) &&
    !PALET.test(s) &&
    !YER.test(s) &&
    !/\b(kamyonet|panelvan)\b/.test(s);
  if (ilan.tonaj != null && ilan.tonaj > 0 && ilan.tonaj <= PARCA_TON) {
    // Hafif ama komple tır isteyen yük parça değildir ("KAPALI 13,60 0-2 TON", "boş pet şişe max 2 ton",
    // "kapak açmalı 13.60 paletli malzeme 3 ton"): açık parça/palet adedi/metre yer yoksa tam tırdır.
    return !kompleTir;
  }
  if (kompleTir && !kucukKg(hamMetin)) return false;
  if (ilan.yukTipi && metinParcaMi(ilan.yukTipi)) return true;
  const satir = rotaSatiriniBul(ilan.nereden ?? null, ilan.nereye ?? null, hamMetin);
  if (satir && metinParcaMi(satir)) return true;
  // Tek ilanlık mesaj: yükleme + indirme satırından fazla yer adı geçmiyor
  const satirIlleri = hamMetin.split(/\n+/).map((l) => new Set(illeriBul(l)).size).filter((n) => n > 0);
  const tekIlan = satirIlleri.length <= 2 && satirIlleri.filter((n) => n >= 2).length <= 1;
  return tekIlan && hamMetin.length < 600 && metinParcaMi(hamMetin);
}
