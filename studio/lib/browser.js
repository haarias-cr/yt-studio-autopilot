// Shared browser setup for the YouTube Studio scripts.
// Everything that identifies you lives in environment variables, never in the code:
//   YTSA_CHANNEL_ID    your channel id (UC...), used for Studio URLs        (required by upload / list-shorts)
//   YTSA_CHANNEL_NAME  channel name shown in Studio; scripts stop if Studio shows another channel (optional)
//   YTSA_PROFILE_DIR   Chromium profile that holds your Studio sign-in      (default: ./profile)
//   YTSA_CHROME        path to Chrome/Chromium                              (default: first one found)
//   YTSA_SHOTS_DIR     where screenshots go                                 (default: ./shots)
//   YTSA_HEADLESS      0 to watch the browser                               (default: 1)
//   YTSA_USER_AGENT    override the user agent                              (optional)
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const ROOT = path.resolve(__dirname, '..', '..');
const PROFILE = process.env.YTSA_PROFILE_DIR || path.join(ROOT, 'profile');
const SHOTS = process.env.YTSA_SHOTS_DIR || path.join(ROOT, 'shots');
const CHANNEL = { id: process.env.YTSA_CHANNEL_ID || '', name: process.env.YTSA_CHANNEL_NAME || '' };
const CANDIDATES = ['/usr/bin/chromium-browser', '/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'];
const UA = process.env.YTSA_USER_AGENT ||
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';

function chromePath() {
  if (process.env.YTSA_CHROME) return process.env.YTSA_CHROME;
  const found = CANDIDATES.find((p) => fs.existsSync(p));
  if (!found) throw new Error('Chrome/Chromium not found: set YTSA_CHROME');
  return found;
}

// One Chromium per profile: if it is already open this throws (SingletonLock). Run jobs through with-lock.sh.
async function open({ viewport = { width: 1440, height: 1000 }, headless } = {}) {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ctx = await chromium.launchPersistentContext(PROFILE, {
    executablePath: chromePath(), headless: headless ?? process.env.YTSA_HEADLESS !== '0', viewport, locale: 'en-US', userAgent: UA,
    args: ['--disable-blink-features=AutomationControlled', '--password-store=basic'],
  });
  const page = ctx.pages()[0] || await ctx.newPage();
  return { ctx, page };
}

const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name + '.png') }).catch(() => {});
const needChannelId = () => { if (!/^UC[\w-]{22}$/.test(CHANNEL.id)) throw new Error('set YTSA_CHANNEL_ID to your channel id (UC...)'); };

// Stop (never switch channels) if Studio is showing a different channel than YTSA_CHANNEL_NAME.
async function verifyChannel(page) {
  const skip = page.getByText(/skip to youtube studio/i).first();
  if (await skip.isVisible().catch(() => false)) { await skip.click(); await page.waitForTimeout(6000); }
  if (!page.url().includes('studio.youtube.com')) throw new Error('not signed in to Studio (run: npm run login)');
  const name = (await page.locator('#entity-name, .entity-name').first().innerText({ timeout: 30000 }).catch(() => '')).trim();
  if (CHANNEL.name && !name.includes(CHANNEL.name)) throw new Error(`Studio shows another channel ("${name || '?'}"), not ${CHANNEL.name}`);
  if (CHANNEL.id && page.url().includes('/channel/') && !page.url().includes(CHANNEL.id)) throw new Error('URL is not channel ' + CHANNEL.id);
  return name;
}

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
module.exports = { open, shot, verifyChannel, needChannelId, CHANNEL, clean };
