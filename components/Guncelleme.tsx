"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const BENIM_SURUM = process.env.UYGULAMA_SURUM;
const KONTROL_MS = 3 * 60 * 1000;
/** Sayfa bu kadar süre önce açıldıysa eski sürüm hemen tazelenir (kullanıcı henüz bir şey yazmamıştır). */
const ACILIS_PENCERESI_MS = 6000;
/** Yenileme döngüsüne girmemek için: en fazla 2 dakikada bir. */
const DENEME_ARASI_MS = 2 * 60 * 1000;
const DENEME_ANAHTAR = "nd_guncelleme_deneme";

/**
 * Uygulamayı en yeni sürüme getirir: service worker güncellenir,
 * önbellekler silinir, sayfa ağdan yeniden yüklenir.
 */
export async function uygulamayiGuncelle(): Promise<void> {
  try {
    if ("serviceWorker" in navigator) {
      const kayitlar = await navigator.serviceWorker.getRegistrations();
      await Promise.all(kayitlar.map((k) => k.update().catch(() => null)));
    }
    if ("caches" in window) {
      const anahtarlar = await caches.keys();
      await Promise.all(anahtarlar.map((a) => caches.delete(a)));
    }
  } catch {
    /* yenileme yine de yapılsın */
  }
  const url = new URL(window.location.href);
  url.searchParams.delete("guncelle");
  window.location.replace(url.toString());
}

async function sunucuSurumu(): Promise<string | null> {
  try {
    const r = await fetch("/api/surum", { cache: "no-store" });
    if (!r.ok) return null;
    const j = (await r.json()) as { surum?: string | null };
    return j.surum ?? null;
  } catch {
    return null;
  }
}

/** Döngü koruması: son denemeden bu yana yeterli süre geçti mi? Geçtiyse yeni deneme zamanını yazar. */
function denemeHakkiVar(): boolean {
  try {
    const son = Number(sessionStorage.getItem(DENEME_ANAHTAR) || 0);
    if (Date.now() - son < DENEME_ARASI_MS) return false;
    sessionStorage.setItem(DENEME_ANAHTAR, String(Date.now()));
  } catch {
    /* sessionStorage yoksa yine de dene */
  }
  return true;
}

/**
 * Sessiz otomatik güncelleme: ekranda düğme, çubuk ya da bildirim YOK.
 * - Sayfa yeni açıldıysa ve sunucuda daha yeni sürüm varsa hemen tazelenir.
 * - Uzun açık kaldıysa, kullanıcı başka sayfaya geçince tazelenir.
 * Sayfanın ortasında asla yenilenmez (yazılan form / çekilen fiş kaybolmasın).
 */
export default function Guncelleme() {
  const yol = usePathname();
  const eskiSurum = useRef(false);
  const acilisZamani = useRef(0);
  const oncekiYol = useRef<string | null>(null);

  // Eski güncelleme bildirimlerine basılırsa (/?guncelle=1) yine tazele
  useEffect(() => {
    acilisZamani.current = Date.now();
    if (new URLSearchParams(window.location.search).has("guncelle") && denemeHakkiVar()) {
      void uygulamayiGuncelle();
    }
  }, []);

  useEffect(() => {
    let iptal = false;
    const kontrol = async () => {
      if (document.visibilityState !== "visible") return;
      const s = await sunucuSurumu();
      if (iptal || !s || !BENIM_SURUM || s === BENIM_SURUM) return;
      eskiSurum.current = true;
      if (Date.now() - acilisZamani.current < ACILIS_PENCERESI_MS && denemeHakkiVar()) void uygulamayiGuncelle();
    };
    void kontrol();
    const zamanlayici = setInterval(() => void kontrol(), KONTROL_MS);
    document.addEventListener("visibilitychange", kontrol);
    return () => {
      iptal = true;
      clearInterval(zamanlayici);
      document.removeEventListener("visibilitychange", kontrol);
    };
  }, []);

  // Eski sürümdeyken kullanıcı başka sayfaya geçtiyse, yeni sayfayı yeni sürümle aç
  useEffect(() => {
    if (oncekiYol.current !== null && oncekiYol.current !== yol && eskiSurum.current && denemeHakkiVar()) {
      void uygulamayiGuncelle();
    }
    oncekiYol.current = yol;
  }, [yol]);

  // Form doldururken de sürüme bak (en fazla 30 sn'de bir): Kaydet'e basmadan eski sürüm anlaşılsın
  useEffect(() => {
    let son = 0;
    const odak = (e: FocusEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest("form")) return;
      if (Date.now() - son < 30_000) return;
      son = Date.now();
      void sunucuSurumu().then((s) => {
        if (s && BENIM_SURUM && s !== BENIM_SURUM) eskiSurum.current = true;
      });
    };
    // Eski sürümle gönderilen form sunucuda bulunamaz (kayıt düşmez, yazılan kaybolur).
    // Göndermeden önce yazılanı sakla, yeni sürümü yükle, alanları geri doldur.
    const gonder = (e: SubmitEvent) => {
      const form = e.target;
      if (!(form instanceof HTMLFormElement)) return;
      formuSakla(form);
      // Gönderim başarılıysa başka sayfaya geçilir ve bu işaret orada silinir;
      // sürüm uyuşmazlığında sayfa yenilenirse yazılanlar geri dolar.
      geriDoldurmaIste();
      // Döngü koruması: 2 dk içinde zaten yenilendiyse gönderimi engelleme
      if (!eskiSurum.current || !denemeHakkiVar()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      void uygulamayiGuncelle();
    };
    document.addEventListener("focusin", odak, true);
    document.addEventListener("submit", gonder, true);
    return () => {
      document.removeEventListener("focusin", odak, true);
      document.removeEventListener("submit", gonder, true);
    };
  }, []);

  // Yenilemeden sonra: aynı sayfadaki formu sakladığımız bilgilerle doldur
  useEffect(() => {
    const t = setTimeout(() => formuGeriDoldur(yol), 400);
    return () => clearTimeout(t);
  }, [yol]);

  return null;
}

/* ---------- Güncelleme sırasında yazılanı korumak ---------- */

const FORM_ANAHTAR = "nd_form_yedek";
const GERI_ANAHTAR = "nd_form_geri";
const FORM_OMUR_MS = 15 * 60 * 1000;

type FormYedek = { yol: string; an: number; alanlar: { ad: string; deger: string; isaret?: boolean }[] };

function formuSakla(form: HTMLFormElement) {
  try {
    const alanlar: FormYedek["alanlar"] = [];
    for (const el of Array.from(form.elements)) {
      if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) continue;
      if (!el.name || el.disabled) continue;
      if (el instanceof HTMLInputElement) {
        if (["hidden", "file", "password", "submit", "button"].includes(el.type)) continue;
        if (el.type === "checkbox" || el.type === "radio") {
          alanlar.push({ ad: el.name, deger: el.value, isaret: el.checked });
          continue;
        }
      }
      alanlar.push({ ad: el.name, deger: el.value });
    }
    const yedek: FormYedek = { yol: window.location.pathname, an: Date.now(), alanlar };
    sessionStorage.setItem(FORM_ANAHTAR, JSON.stringify(yedek));
  } catch {
    /* saklanamadıysa gönderim yine sürer */
  }
}

/** Hata ekranı ya da sürüm koruması yenilemeden önce çağırır. */
export function geriDoldurmaIste() {
  try {
    sessionStorage.setItem(GERI_ANAHTAR, String(Date.now()));
  } catch {
    /* yok */
  }
}

function degerYaz(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, deger: string) {
  // React kontrollü alanlar: yerel setter + input/change olayı
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, deger);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function formuGeriDoldur(yol: string) {
  let yedek: FormYedek | null = null;
  try {
    const istek = Number(sessionStorage.getItem(GERI_ANAHTAR) || 0);
    if (!istek || Date.now() - istek > FORM_OMUR_MS) return;
    yedek = JSON.parse(sessionStorage.getItem(FORM_ANAHTAR) || "null") as FormYedek | null;
    sessionStorage.removeItem(GERI_ANAHTAR);
    if (!yedek || yedek.yol !== yol || Date.now() - yedek.an > FORM_OMUR_MS) return;
  } catch {
    return;
  }
  const form = document.querySelector("form");
  if (!form || !yedek) return;
  const bul = (ad: string) => Array.from(form.elements).filter((e) => (e as HTMLInputElement).name === ad) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[];
  // Önce seçimler (ör. "Yeni firma" seçilince firma adı kutusu açılır), sonra kalan alanlar
  const secimler = yedek.alanlar.filter((a) => bul(a.ad)[0] instanceof HTMLSelectElement);
  const digerleri = yedek.alanlar.filter((a) => !(bul(a.ad)[0] instanceof HTMLSelectElement));
  for (const a of secimler) for (const el of bul(a.ad)) degerYaz(el, a.deger);
  setTimeout(() => {
    for (const a of digerleri) {
      for (const el of bul(a.ad)) {
        if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
          if (el.value === a.deger && el.checked !== Boolean(a.isaret)) el.click();
        } else if (el.value !== a.deger) {
          degerYaz(el, a.deger);
        }
      }
    }
    duyur("Uygulama güncellendi. Yazdıkların duruyor, kontrol edip Kaydet'e tekrar bas.");
  }, 250);
}

function duyur(metin: string) {
  try {
    const kutu = document.createElement("div");
    kutu.setAttribute("role", "status");
    kutu.textContent = metin;
    Object.assign(kutu.style, {
      position: "fixed",
      left: "50%",
      top: "calc(12px + env(safe-area-inset-top))",
      transform: "translateX(-50%)",
      zIndex: "400",
      maxWidth: "92vw",
      background: "#166534",
      color: "#fff",
      fontWeight: "700",
      fontSize: "14px",
      padding: "10px 16px",
      borderRadius: "14px",
      boxShadow: "0 8px 24px rgba(0,0,0,.2)",
    } as Partial<CSSStyleDeclaration>);
    document.body.appendChild(kutu);
    setTimeout(() => kutu.remove(), 7000);
  } catch {
    /* yok */
  }
}
