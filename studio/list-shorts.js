// list-shorts.js (read-only): list the Shorts in Studio > Content > Shorts as "id | title | visibility | date".
const { open, shot, needChannelId, CHANNEL, clean } = require('./lib/browser');
(async () => {
  needChannelId();
  const { ctx, page } = await open({ viewport: { width: 1600, height: 1400 } });
  try {
    await page.goto(`https://studio.youtube.com/channel/${CHANNEL.id}/videos/short`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.locator('ytcp-video-row').first().waitFor({ timeout: 45000 }); await page.waitForTimeout(4000);
    const rows = await page.locator('ytcp-video-row').evaluateAll((rs) => rs.map((r) => {
      const a = r.querySelector('a#thumbnail-anchor, a[href*="/video/"]');
      const id = a ? (a.getAttribute('href').match(/video\/([^/]+)/) || [])[1] : '?';
      const t = (sel) => ((r.querySelector(sel) || {}).innerText || '');
      return [id, t('#video-title'), t('.tablecell-visibility'), t('.tablecell-date')];
    }));
    console.log(rows.map((r) => r.map(clean).join(' | ')).join('\n'));
  } catch (e) { console.error('ERROR', e.message); await shot(page, 'list_error'); process.exitCode = 1; }
  finally { await ctx.close(); }
})();
