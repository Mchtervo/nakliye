/**
 * Ana adresten /peri açılınca Peri'nin kendi adresine (peri.<alan>) yönlendirme hedefi.
 * Host bir IP ya da localhost ise "peri.127.0.0.1" geçersiz URL olur (WHATWG ayrıştırıcı
 * sayıyla biten host'u IPv4 sanar) ve middleware 500 verirdi. O durumda PERI_HOST
 * tanımlıysa ona, değilse yönlendirmeden (null) devam edilir.
 */
export function periYonlendirmeHedefi(
  host: string,
  pathname: string,
  search: string,
  periHost?: string
): string | null {
  // Port'u ayır; IPv6 köşeli parantezli biçimi ([::1]:3200) de dahil
  const ad = (host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.split(":")[0]).toLowerCase();
  const ipYaDaYerel = !ad || ad === "localhost" || ad.startsWith("[") || /^(\d+\.){3}\d+$/.test(ad);
  const hedefHost = ipYaDaYerel ? periHost?.trim() || null : `peri.${ad}`;
  if (!hedefHost) return null;
  const url = `https://${hedefHost}${pathname}${search}`;
  try {
    new URL(url);
  } catch {
    return null;
  }
  return url;
}
