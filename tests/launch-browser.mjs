import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

function findCachedHeadlessShell() {
  const base = process.env.LOCALAPPDATA
    ? join(process.env.LOCALAPPDATA, 'ms-playwright')
    : null;
  if (!base || !existsSync(base)) return undefined;
  const shellDirs = readdirSync(base)
    .filter((d) => d.startsWith('chromium_headless_shell-'))
    .sort()
    .reverse();
  for (const d of shellDirs) {
    const exe = join(base, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
    if (existsSync(exe)) return exe;
  }
  const fullDirs = readdirSync(base)
    .filter((d) => d.startsWith('chromium-'))
    .sort()
    .reverse();
  for (const d of fullDirs) {
    const exe = join(base, d, 'chrome-win64', 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  return undefined;
}

export async function launchHeadlessChromium() {
  try {
    return await chromium.launch({ headless: true, timeout: 15000 });
  } catch {
    const cached = findCachedHeadlessShell();
    if (cached) {
      return await chromium.launch({
        headless: true,
        executablePath: cached,
        timeout: 15000,
      });
    }
    return await chromium.launch({ headless: true, channel: 'chrome', timeout: 15000 });
  }
}
