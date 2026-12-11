// related.js: set the "Related video" of a Short (the link shown under it) to one of your long videos.
// usage: node studio/related.js SHORT_ID "part of the long video's title" [--save]
// Without --save it only selects and takes screenshots. The long video must be public.
const { open, shot, clean } = require('./lib/browser');
(async () => {
  const [id, title] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const save = process.argv.includes('--save');
  if (!id || !title) { console.error('usage: node studio/related.js SHORT_ID "long video title" [--save]'); process.exit(2); }
  const { ctx, page } = await open();
  const field = page.locator('#linked-video-editor-link');
  try {
    await page.goto(`https://studio.youtube.com/video/${id}/edit`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await field.waitFor({ timeout: 45000 }); await page.waitForTimeout(3000);
    console.log('before:', clean(await field.innerText()));
    await field.click(); await page.waitForTimeout(2000); await shot(page, `related_${id}_1_picker`);
    const item = page.getByText(title, { exact: false }).last();
    await item.waitFor({ timeout: 20000 }); await item.click(); await page.waitForTimeout(2000);
    await shot(page, `related_${id}_2_selected`);
    console.log('after (not saved yet):', clean(await field.innerText()));
    if (save) {
      await page.locator('#save').click(); await page.waitForTimeout(6000);
      await shot(page, `related_${id}_3_saved`);
      console.log('saved');
    }
  } catch (e) {
    console.error('ERROR', e.message); await shot(page, `related_${id}_error`); process.exitCode = 1;
  } finally { await ctx.close(); }
})();
