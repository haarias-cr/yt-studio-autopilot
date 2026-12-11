// captions.js: upload and publish a timed caption file (.srt) in YouTube Studio (no Data API quota needed).
// usage: node studio/captions.js VIDEO_ID file.srt "Studio language name" [--default]
//   --default   the file is in the video's own language: uses "Upload manual" on the Languages page.
//   otherwise   "Add language" -> Subtitles "Add" -> "Upload file".
// Studio language names look like: English, Spanish, Portuguese (Brazil), French, Italian, Chinese (Simplified).
// If the video has no language yet, it is set to YTSA_VIDEO_LANGUAGE (default English) for THIS video only:
// the "make this the default for my channel" box is unticked, so channel settings never change.
const { open, shot } = require('./lib/browser');
(async () => {
  const [id, file, lang] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const isDefault = process.argv.includes('--default');
  const videoLang = process.env.YTSA_VIDEO_LANGUAGE || 'English';
  if (!id || !file || !lang) { console.error('usage: node studio/captions.js VIDEO_ID file.srt "Language" [--default]'); process.exit(2); }
  const tag = `${id}_${lang.replace(/\W+/g, '')}`;
  const { ctx, page } = await open();
  const pickMenuItem = (text) => page.evaluate((L) => {   // menu items outside the viewport are not clickable by locator
    const its = [...document.querySelectorAll('tp-yt-paper-item')].filter((e) => (e.innerText || '').trim() === L && e.offsetParent);
    if (its.length) { const e = its[its.length - 1]; e.scrollIntoView({ block: 'center' }); e.click(); }
    return its.length;
  }, text);
  try {
    await page.goto(`https://studio.youtube.com/video/${id}/translations`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(10000);
    if (await page.getByText('Set language', { exact: true }).isVisible().catch(() => false)) {
      await page.getByText('Set language', { exact: true }).click(); await page.waitForTimeout(1500);
      if (!(await pickMenuItem(videoLang))) throw new Error('video language not offered: ' + videoLang);
      await page.waitForTimeout(800);
      const box = page.locator('ytcp-checkbox-lit:visible').first();
      if ((await box.getAttribute('aria-checked')) === 'true') await page.getByText('Make this the default for my channel').click();
      await page.getByRole('button', { name: 'Confirm' }).filter({ visible: true }).first().click(); await page.waitForTimeout(6000);
      console.log(`video language set to ${videoLang} (this video only)`);
    }
    if (isDefault) {
      await page.locator('#upload-default-language-button').click();
    } else {
      await page.locator('#add-translations-button').click(); await page.waitForTimeout(2000);
      if (!(await pickMenuItem(lang))) throw new Error('language not offered (already added, or another name): ' + lang);
      await page.waitForTimeout(4000);
      await page.locator('#language-details-text-button-subtitles').click(); await page.waitForTimeout(3000);
      await page.locator('#choose-upload-file').click();
    }
    await page.waitForTimeout(2000);
    await page.getByText('With timing', { exact: true }).click(); await page.waitForTimeout(500);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 20000 }),
      page.getByRole('button', { name: 'Continue' }).filter({ visible: true }).first().click()]);
    await chooser.setFiles(file); await page.waitForTimeout(8000);
    let pub = page.locator('#publish-button').filter({ visible: true }).first();
    if (!(await pub.isVisible().catch(() => false))) {         // the editor may need reopening to reach Publish
      await page.locator(isDefault ? '#m2-editor-button' : '#language-details-text-button-subtitles').click().catch(() => {});
      await page.waitForTimeout(6000);
      pub = page.locator('#publish-button').filter({ visible: true }).first();
    }
    await pub.click({ timeout: 20000 }); await page.waitForTimeout(8000);
    await shot(page, `captions_${tag}`);
    console.log('✓ published', id, lang);
  } catch (e) {
    console.error('ERROR', e.message.slice(0, 300)); await shot(page, `captions_${tag}_error`); process.exitCode = 1;
  } finally { await ctx.close(); }
})();
