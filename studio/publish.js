// publish.js: make an uploaded or scheduled video Public now.
// usage: node studio/publish.js VIDEO_ID [--save]   (without --save: picks Public and takes screenshots, does not save)
const { open, shot, clean } = require('./lib/browser');
(async () => {
  const id = process.argv[2];
  const save = process.argv.includes('--save');
  if (!id) { console.error('usage: node studio/publish.js VIDEO_ID [--save]'); process.exit(2); }
  const { ctx, page } = await open();
  try {
    await page.goto(`https://studio.youtube.com/video/${id}/edit`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const vis = page.locator('ytcp-video-metadata-visibility').first();
    await vis.waitFor({ timeout: 45000 }); await page.waitForTimeout(3000);
    console.log('before:', clean(await vis.innerText()));
    await vis.click(); await page.waitForTimeout(2000); await shot(page, `publish_${id}_1_dialog`);
    const pub = page.locator('tp-yt-paper-radio-button[name="PUBLIC"]').first();
    if (!(await pub.isVisible().catch(() => false))) { await page.getByText(/save or publish/i).first().click().catch(() => {}); await page.waitForTimeout(1000); }
    await pub.click(); await page.waitForTimeout(1000); await shot(page, `publish_${id}_2_public`);
    await page.locator('#save-button:visible, ytcp-button#save-button:visible').first().click(); await page.waitForTimeout(1500);
    console.log('visibility (not saved yet):', clean(await vis.innerText()));
    if (save) {
      await page.locator('#save').click(); await page.waitForTimeout(7000);
      await shot(page, `publish_${id}_3_saved`);
      console.log('saved');
    }
  } catch (e) {
    console.error('ERROR', e.message); await shot(page, `publish_${id}_error`); process.exitCode = 1;
  } finally { await ctx.close(); }
})();
