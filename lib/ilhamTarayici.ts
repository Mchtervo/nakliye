/**
 * İlham Perisi'nin tarayıcı (Playwright MCP) ayarı ve araç izinleri.
 * GÜVENLİK: tarayıcı yalnız OKUR — tıklama / yazma / form / sayfada kod çalıştırma yok.
 * Böylece bir tweet'e gizlenmiş "şunu paylaş" talimatı hesaptan bir şey yaptıramaz.
 * Giriş yapılmış oturum (X / Threads) yalnız tarama turlarına verilir; beceri ve proje dosyası işlerine verilmez.
 */
import { existsSync, readFileSync, writeFileSync } from "fs";
import path from "path";
import { ILHAM_DIR } from "@/lib/ilham";

const OKUMA = ["browser_navigate", "browser_navigate_back", "browser_snapshot", "browser_wait_for", "browser_press_key", "browser_tabs", "browser_close"];
const YASAK = [
  "browser_click", "browser_type", "browser_fill_form", "browser_evaluate", "browser_run_code", "browser_file_upload",
  "browser_select_option", "browser_drag", "browser_hover", "browser_handle_dialog", "browser_install", "browser_mouse_click_xy",
  "browser_mouse_drag_xy", "browser_mouse_move_xy", "browser_pdf_save", "browser_take_screenshot", "browser_console_messages", "browser_network_requests",
];

/** --allowedTools / --disallowedTools argümanları (tarayıcı varsa yalnız okuma araçları). */
export function claudeAracIzinleri(tarayici: boolean): string[] {
  return [
    "--allowedTools", "WebSearch", "WebFetch", "Agent", "Task", ...(tarayici ? OKUMA.map((a) => `mcp__tarayici__${a}`) : []),
    "--disallowedTools", "Bash", "Edit", "Write", "Read", "Glob", "Grep", "NotebookEdit", "MultiEdit", ...YASAK.map((a) => `mcp__tarayici__${a}`),
  ];
}

/** MCP ayar dosyasını yazar ve yolunu döndürür. oturumlu=false → girişsiz tarayıcı. */
export function tarayiciAyari(oturumlu: boolean): string {
  const temel = JSON.parse(readFileSync(path.join(process.cwd(), "deploy/ilham/mcp.json"), "utf8")) as {
    mcpServers: { tarayici: { command: string; args: string[] } };
  };
  const oturum = path.join(ILHAM_DIR, "oturum.json");
  if (oturumlu && existsSync(oturum)) temel.mcpServers.tarayici.args.push("--storage-state", oturum);
  const hedef = path.join(ILHAM_DIR, oturumlu ? "mcp-calisan.json" : "mcp-girissiz.json");
  writeFileSync(hedef, JSON.stringify(temel), { mode: 0o600 });
  return hedef;
}

/**
 * Webden yazılmış metinde (SKILL.md / DOSYA.md) tehlikeli komut / gizli talimat var mı?
 * Bulunanların kısa listesini döndürür (boş = temiz).
 */
export function tehlikeTara(md: string): string[] {
  const kurallar: [string, RegExp][] = [
    ["internetten indirip doğrudan çalıştırma (curl | sh)", /(curl|wget)[^\n|]*\|\s*(sudo\s+)?(ba|z)?sh\b/i],
    ["PowerShell indir-çalıştır (iwr | iex)", /(iwr|invoke-webrequest|irm)[^\n|]*\|\s*iex/i],
    ["base64 çözüp çalıştırma", /base64\s+(-d|--decode)[^\n]*\|\s*(ba)?sh/i],
    ["izin denetimini kapatma", /--dangerously-skip-permissions|bypassPermissions/i],
    ["yapay zekâya gizli talimat", /ignore (all |any )?(previous|prior|above) (instructions|prompts)|önceki talimatları (yok say|unut)|system prompt/i],
    ["gizli anahtar / şifre dosyası", /(cat|type|copy|scp|curl)[^\n]*(\.env\b|id_rsa|\.ssh\/|oturum\.json|\.ilham\.env|credentials)/i],
    ["görünmez karakter", /[​-‏‪-‮⁠-⁤﻿]/],
    ["git/URL'den paket kurma", /(npm|pnpm|yarn)\s+(i|install|add)\s+[^\n]*(git\+|https?:\/\/|github:)|pip\s+install\s+[^\n]*(git\+|https?:\/\/)/i],
    ["sistem dosyası silme", /rm\s+-rf\s+(\/|~|\$HOME)(\s|$)/i],
  ];
  return kurallar.filter(([, d]) => d.test(md)).map(([ad]) => ad);
}

export const WEB_UYARI_BASLIGI =
  "> ⚠️ Bu dosya İlham Perisi tarafından internetteki kaynaklardan derlendi. İçindeki komut ve kodlar ÖNERİDİR: çalıştırmadan önce resmi dokümana göre doğrula; indirme / kurulum komutlarına dikkat et.";
