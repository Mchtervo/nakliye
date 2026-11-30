import { illeriBul, sadelestir } from "@/lib/iller";
import { rotaSatiriniBul, rotaSatirSayisi } from "@/lib/kaynaklar/rotaDogrula";

/**
 * Unicode küçük-büyük harf (small-caps: ᴛʀ, ʀᴏ, ʙɢ, ʀᴜ vb.) ülke kodlarını
 * normal ASCII harfe çevirir; 🇹🇷 / ᴛʀ önekini yer adından ayırır ki "🇹🇷MANİSA" veya "ᴛʀMANİSA"
 * sorunsuz "Manisa" olarak okunsun, "🇷🇴ROMANYA" / "ʀᴏSİBİU" ise yabancı kod olarak yakalansın.
 */
const SMALL_CAPS_HARITA: Record<string, string> = {
  "ᴀ": "a",
  "ʙ": "b",
  "ᴄ": "c",
  "ᴅ": "d",
  "ᴇ": "e",
  "ғ": "f",
  "ɢ": "g",
  "ʜ": "h",
  "ɪ": "i",
  "ᴊ": "j",
  "ᴋ": "k",
  "ʟ": "l",
  "ᴍ": "m",
  "ɴ": "n",
  "ᴏ": "o",
  "ᴘ": "p",
  "ǫ": "q",
  "ʀ": "r",
  "ꜱ": "s",
  "ᴛ": "t",
  "ᴜ": "u",
  "ᴠ": "v",
  "ᴡ": "w",
  "ʏ": "y",
  "ᴢ": "z",
};

const SMALL_CAPS_RE = /[ᴀʙᴄᴅᴇғɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡʏᴢ]/gu;

/** Yabancı small-caps 2 harfli ülke önekleri ("ʀᴏSİBİU", "ʙɢPLOVDİV", "ʀᴜKRASNODAR" vb.) */
const YABANCI_SMALL_CAPS_ULKE =
  /(?:^|[\s:*\-(\[])(?:ʀᴏ|ʙɢ|ʀᴜ|ɢᴇ|ᴀᴢ|ɪǫ|ɪʀ|ꜱʏ|ᴅᴇ|ɢʀ|ᴜᴀ|ᴘʟ|ʜᴜ|ʀꜱ|ɪᴛ|ғʀ|ɴʟ|ʙᴇ|ᴀᴛ|ᴇꜱ|ɢʙ|ᴋᴢ|ᴜᴢ|ᴛᴍ|ᴍᴅ|ᴍᴋ|ᴀʟ|ʙᴀ|ʜʀ|ꜱɪ)/u;

/** "YÜKLEME : ROSİBİU" veya "BOŞALTMA : BGPLOVDİV" gibi büyük harfli bitişik ülke kodu önekleri */
const YABANCI_ETIKET_ULKE_ONEK =
  /(?:yükleme|yukleme|boşaltma|bosaltma|çıkış|cikis|varış|varis|teslim)\s*[:\-]\s*\*?\s*(?:RO|BG|RU|GE|AZ|IQ|IR|SY|DE|GR|UA|PL|HU|RS|IT|FR|NL|BE|AT|ES|GB|KZ|UZ|TM|MD|MK|AL|BA|HR|SI)\s*[A-ZÇĞİÖŞÜ]{3,}/u;

/** 🇹🇷 dışındaki tüm ülke bayrağı emojileri */
export function yabanciBayrakVarMi(metin: string): boolean {
  const bayraklar = metin.match(/[\u{1F1E6}-\u{1F1FF}]{2}/gu);
  if (!bayraklar) return false;
  return bayraklar.some((b) => b !== "🇹🇷");
}

/** Small-caps ᴛʀ / 🇹🇷 ülke kodunu yer adından ayırır ("ᴛʀMANİSA" -> "MANİSA"). */
export function trBayrakOnEkTemizle(metin: string): string {
  return metin
    .replace(/🇹🇷/gu, " ")
    .replace(/ᴛʀ(?=[A-ZÇĞİÖŞÜa-zçğıöşü])/gu, " ")
    .replace(SMALL_CAPS_RE, (ch) => SMALL_CAPS_HARITA[ch] ?? ch);
}

/**
 * Yurt dışı ülke, şehir, gümrük/sınır kapısı ve ihracat terimleri (`sadelestir` sonrası aranır).
 * Not: Türkiye içi il/ilçe adlarıyla çakışabilecek kısa kelimeler kesinlikle konulmaz!
 */
const YURT_DISI_SADE_RE = new RegExp(
  "\\b(" +
    [
      // Genel ihracat / gümrük / sınır kapıları
      "yurt disi", "yurtdisi", "ihracat", "ithalat", "tir karnesi", "cmr li",
      "kapikule", "hamzabeyli", "ipsala", "pazarkule", "sarp sinir", "gurbulak", "habur", "cilvegozu", "bazargan",
      // Ülkeler & KKTC
      "romanya", "bulgaristan", "rusya", "gurcistan", "azerbaycan", "irak", "iran", "suriye",
      "yunanistan", "almanya", "italya", "fransa", "ispanya", "portekiz", "hollanda", "belcika",
      "avusturya", "isvicre", "polonya", "macaristan", "cekya", "slovakya", "sirbistan",
      "hirvatistan", "slovenya", "bosna", "karadag", "kosova", "makedonya", "arnavutluk",
      "moldova", "ukrayna", "belarus", "ingiltere", "kazakistan", "ozbekistan", "turkmenistan",
      "kirgizistan", "tacikistan", "kibris", "kktc",
      // Romanya & Bulgaristan şehirleri
      "sibiu", "bukres", "bucuresti", "constanta", "kostence", "cluj", "timisoara", "brasov", "ploiesti", "craiova",
      "plovdiv", "filibe", "sofya", "sofia", "yambol", "varna", "burgas", "ruse", "ruscuk", "svilengrad", "haskovo", "stara zagora",
      // Rusya, Ukrayna, Belarus, Moldova
      "krasnodar", "moskova", "moscow", "rostov", "novorossiysk", "voronej", "petersburg", "vladikavkaz", "soci",
      "kiev", "kyiv", "odesa", "odessa", "lviv", "harkov", "dnipro", "kisinev", "minsk", "brest",
      // Kafkasya & Orta Doğu & Kıbrıs & Orta Asya
      "tiflis", "tbilisi", "batum", "batumi", "poti", "kutaisi", "rustavi",
      "baku", "sumgayit", "nahcivan",
      "erbil", "zaho", "zago", "duhok", "suleymaniye", "bagdat", "musul", "kerkuk", "basra",
      "tahran", "tebriz", "urmiye", "isfahan", "meshed",
      "halep", "idlib", "lazkiye",
      "lefkosa", "girne", "gazimagusa", "magusa",
      "almati", "astana", "cimkent", "aktau", "atirau", "taskent", "semerkant", "buhara", "askabat", "biskek", "dusanbe",
      // Balkanlar & Avrupa ana lojistik merkezleri
      "selanik", "atina", "kavala", "gumulcine", "dedeagac", "iskece",
      "uskup", "pristine", "tiran", "saraybosna", "belgrad", "zagreb", "ljubljana",
      "budapeste", "varsova", "krakow", "wroclaw", "poznan", "prag", "viyana", "linz", "graz",
      "munih", "berlin", "frankfurt", "hamburg", "stuttgart", "duisburg", "dusseldorf", "nurnberg", "hannover", "dortmund",
      "milano", "torino", "bologna", "verona", "trieste", "napoli",
      "marsilya", "lyon", "madrid", "barselona", "valencia",
      "rotterdam", "amsterdam", "venlo", "antwerp", "bruksel", "londra", "dover",
    ].join("|") +
    ")\\b"
);

/** Bitişik ülke koduyla yazılmış yabancı adlar ("roromanya", "rurusya", "bgplovdiv", "rosibiu", "rukrasnodar", "bgyambol") */
const YABANCI_BITISIK_RE =
  /\b(?:roromanya|rosibiu|robukres|bgbulgaristan|bgplovdiv|bgsofya|bgyambol|bgvarna|bgburgas|rurusya|rukrasnodar|rumoskova|rurostov|gegurcistan|getiflis|gebatum|azazerbaycan|azbaku|iqirak|iqerbil|iqzaho|iriran|irtahran|irtebriz|deduisburg|demunih|deberlin)\b/;

/** Verilen metin parçası (satır, blok veya yer adı) açıkça yurt dışı işareti taşıyor mu? */
export function yurtDisiMetinMi(metin: string | null | undefined): boolean {
  if (!metin) return false;
  if (yabanciBayrakVarMi(metin)) return true;
  if (YABANCI_SMALL_CAPS_ULKE.test(metin)) return true;
  if (YABANCI_ETIKET_ULKE_ONEK.test(metin)) return true;
  const sadeHam = sadelestir(metin);
  if (YURT_DISI_SADE_RE.test(sadeHam) || YABANCI_BITISIK_RE.test(sadeHam)) return true;
  const sadeNorm = sadelestir(trBayrakOnEkTemizle(metin));
  return YURT_DISI_SADE_RE.test(sadeNorm) || YABANCI_BITISIK_RE.test(sadeNorm);
}

/** Mesajı "---" / "___" / "===" ayırıcılarına göre bloklara ayırır. */
export function mesajBloklarinaBol(metin: string): string[] {
  return metin
    .split(/\n\s*(?:[-_=*]{4,})\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);
}

/**
 * Mesajın TAMAMI yurt dışı mı? (AI'ye hiç göndermeden ön filtrede elemek için.)
 * - Bloklu mesajlarda (örn. HN lojistik "---" ayraçlı 6 blok): her yük bloğunda yurt dışı varsa -> true.
 * - Bloksuz mesajlarda: yurt dışı işareti var VE yurt içi çift illi temiz rota satırı yoksa -> true.
 */
export function tamamiYurtDisiMi(metin: string): boolean {
  if (!yurtDisiMetinMi(metin)) return false;
  const bloklar = mesajBloklarinaBol(metin);
  if (bloklar.length >= 2) {
    const yukBloklari = bloklar.filter(
      (b) => illeriBul(b).length > 0 || /\b(yukleme|bosaltma|cikis|varis)\b/.test(sadelestir(b))
    );
    return yukBloklari.length > 0 && yukBloklari.every((b) => yurtDisiMetinMi(b) || new Set(illeriBul(b)).size < 2);
  }
  const temizYurtIciSatirVar = metin
    .split(/\r?\n/)
    .some((satir) => !yurtDisiMetinMi(satir) && new Set(illeriBul(satir)).size >= 2);
  return !temizYurtIciSatirVar;
}

/**
 * Çözümlenmiş tek bir ilan yurt dışı ile ilişkili mi?
 * Hem nereden/nereye alanlarına hem ilgili blok/satıra bakar.
 */
export function ilanYurtDisiMi(
  ilan: { nereden?: string | null; nereye?: string | null },
  hamMetin?: string | null
): boolean {
  if (yurtDisiMetinMi(ilan.nereden) || yurtDisiMetinMi(ilan.nereye)) return true;
  if (!hamMetin || !yurtDisiMetinMi(hamMetin)) return false;
  if (tamamiYurtDisiMi(hamMetin)) return true;

  const bloklar = mesajBloklarinaBol(hamMetin);
  if (bloklar.length >= 2) {
    const sNereden = sadelestir(ilan.nereden || "");
    const sNereye = sadelestir(ilan.nereye || "");
    const eslesenBloklar = bloklar.filter((b) => {
      const sb = sadelestir(b);
      const nOk = !sNereden || sb.includes(sNereden) || illeriBul(b).some((il) => sadelestir(il) === sNereden);
      const vOk = !sNereye || sb.includes(sNereye) || illeriBul(b).some((il) => sadelestir(il) === sNereye);
      return nOk && vOk;
    });
    if (eslesenBloklar.length > 0 && eslesenBloklar.every((b) => yurtDisiMetinMi(b))) {
      return true;
    }
  }

  const satir =
    ilan.nereden && ilan.nereye ? rotaSatiriniBul(ilan.nereden, ilan.nereye, hamMetin) : null;
  if (satir && yurtDisiMetinMi(satir)) return true;
  if (!satir && rotaSatirSayisi(hamMetin) <= 2 && tamamiYurtDisiMi(hamMetin)) return true;
  return false;
}
