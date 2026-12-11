// status.js (read-only): print the Related video and the Visibility of each video id.
// usage: node studio/status.js VIDEO_ID [VIDEO_ID ...]
const { open, clean } = require('./lib/browser');
(async () => {
  const { ctx, page } = await open();
  for (const id of process.argv.slice(2)) {
    try {
      await page.goto(`https://studio.youtube.com/video/${id}/edit`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      const field = page.locator('#linked-video-editor-link');
      await field.waitFor({ timeout: 45000 }); await page.waitForTimeout(3000);
      const vis = await page.locator('ytcp-video-metadata-visibility').first().innerText().catch(() => '?');
      console.log(id, '|', clean(await field.innerText()), '|', clean(vis));
    } catch (e) { console.log(id, 'ERROR', e.message.split('\n')[0]); }
  }
  await ctx.close();
})();
