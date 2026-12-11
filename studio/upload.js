// upload.js: upload a video through YouTube Studio as PRIVATE (no Data API quota needed).
// usage: node studio/upload.js VIDEO.mp4 META.json [--stop STAGE]
//   META.json: { "title": "...", "description": "...", "tags": ["..."] }   (see examples/meta.example.json)
//   --stop STAGE: debug, stop right after that stage WITHOUT saving. Stages, in order:
//       start, channel, dialog, file, details, next, visibility, progress, save, done
//     `--stop dialog` hands no file to YouTube (safe any time). From `file` on, stopping leaves a draft in Studio.
// Screenshots go to YTSA_SHOTS_DIR. The last stdout line is always JSON:
//   {"ok":true,"id":"...","stage":"done"}  or  {"ok":false,"stage":"...","error":"..."}
// Videos are marked "not made for kids"; change S.notForKids if your channel needs otherwise.
const fs = require('fs');
const path = require('path');
const { open, shot, verifyChannel, needChannelId, CHANNEL } = require('./lib/browser');
const STAGES = ['start', 'channel', 'dialog', 'file', 'details', 'next', 'visibility', 'progress', 'save', 'done'];
const args = process.argv.slice(2);
const iStop = args.indexOf('--stop');
const STOP = iStop >= 0 ? args[iStop + 1] : null;
const [VIDEO, META] = args.filter((a, i) => !a.startsWith('--') && !(iStop >= 0 && i === iStop + 1));

const S = {
  dialog: 'ytcp-uploads-dialog tp-yt-paper-dialog#dialog',
  fileInput: 'ytcp-uploads-dialog input[type="file"]',
  create: 'button[aria-label="Create"], #create-icon',
  uploadVideos: '#text-item-0, tp-yt-paper-item:has-text("Upload videos")',
  title: 'ytcp-uploads-dialog #title-textarea #textbox',
  description: 'ytcp-uploads-dialog #description-textarea #textbox',
  notForKids: 'ytcp-uploads-dialog tp-yt-paper-radio-button[name="VIDEO_MADE_FOR_KIDS_NOT_MFK"]',
  showMore: 'ytcp-uploads-dialog #toggle-button',
  tags: 'ytcp-uploads-dialog #tags-container input#text-input, ytcp-uploads-dialog ytcp-free-text-chip-bar input',
  link: 'ytcp-uploads-dialog a.ytcp-video-info, ytcp-uploads-dialog .video-url-fadeable a, ytcp-uploads-dialog a[href*="youtu.be/"], ytcp-uploads-dialog a[href*="/shorts/"]',
  next: 'ytcp-uploads-dialog #next-button',
  private: 'ytcp-uploads-dialog tp-yt-paper-radio-button[name="PRIVATE"]',
  progress: 'ytcp-uploads-dialog ytcp-video-upload-progress .progress-label, ytcp-uploads-dialog .progress-label',
  save: 'ytcp-uploads-dialog #done-button',
  close: 'ytcp-button#close-button, #close-button',
  error: 'ytcp-uploads-dialog .error-short, ytcp-uploads-dialog #error-message, ytcp-uploads-dialog .error-details',
};

let stage = 'start';
let n = 0;
const result = (obj) => { console.log(JSON.stringify(obj)); };
const idFrom = (href) => { const m = /(?:youtu\.be\/|\/shorts\/|[?&]v=|\/video\/)([A-Za-z0-9_-]{11})/.exec(href || ''); return m ? m[1] : null; };
const DONE_RE = /upload complete|checks complete|processing|finished|no issues found/i;

(async () => {
  let meta;
  try {
    needChannelId();
    if (!VIDEO || !META) throw new Error('usage: node studio/upload.js VIDEO.mp4 META.json [--stop STAGE]');
    if (STOP && !STAGES.includes(STOP)) throw new Error('unknown stage: ' + STOP);
    if (!fs.existsSync(VIDEO) || fs.statSync(VIDEO).size < 1000) throw new Error('video not found: ' + VIDEO);
    meta = JSON.parse(fs.readFileSync(META, 'utf8'));
    meta.title = String(meta.title || '').trim();
    meta.description = String(meta.description || '').trim();
    meta.tags = (Array.isArray(meta.tags) ? meta.tags : []).map((t) => String(t).replace(/[.,<>#"]/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
    if (!meta.title || meta.title.length > 100) throw new Error('title is empty or longer than 100 characters');
  } catch (e) { result({ ok: false, stage, error: e.message }); process.exit(1); }

  let ctx, page;
  try { ({ ctx, page } = await open()); }
  catch (e) { console.error('ERROR opening Chromium:', e.message); result({ ok: false, stage, error: String(e.message).slice(0, 300) }); process.exit(1); }

  const step = async (next) => {             // close the stage that just ended; true = stop here (--stop)
    n += 1; await shot(page, `upload_${n}_${stage}`);
    console.log('stage done:', stage);
    if (STOP === stage) return true;
    stage = next;
    return false;
  };
  const type = async (sel, text) => {
    const box = page.locator(sel).first();
    await box.waitFor({ state: 'visible', timeout: 30000 });
    await box.click();
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Delete');
    await page.keyboard.insertText(text);
    await page.waitForTimeout(600);
    return (await box.innerText()).trim();
  };

  let id = null;
  try {
    // the upload dialog has its own URL
    await page.goto(`https://studio.youtube.com/channel/${CHANNEL.id}/videos/upload?d=ud`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(6000);
    if (await step('channel')) return result({ ok: true, stage: STOP, stopped: true });

    console.log('channel:', await verifyChannel(page));
    if (await step('dialog')) return result({ ok: true, stage: STOP, stopped: true });

    if (!(await page.locator(S.dialog).first().isVisible().catch(() => false))) {
      console.log('dialog did not open from the URL: Create > Upload videos');
      await page.locator(S.create).first().click();
      await page.waitForTimeout(1200);
      await page.locator(S.uploadVideos).first().click();
    }
    await page.locator(S.dialog).first().waitFor({ state: 'visible', timeout: 30000 });
    await page.locator(S.fileInput).first().waitFor({ state: 'attached', timeout: 30000 });
    if (await step('file')) return result({ ok: true, stage: STOP, stopped: true });

    // from here on YouTube has the file
    await page.locator(S.fileInput).first().setInputFiles(path.resolve(VIDEO));
    await page.locator(S.title).first().waitFor({ state: 'visible', timeout: 180000 });
    await page.waitForTimeout(3000);
    if (await step('details')) return result({ ok: true, stage: STOP, stopped: true });

    const typed = await type(S.title, meta.title);
    if (typed !== meta.title) throw new Error(`title did not stick: "${typed.slice(0, 80)}"`);
    if (meta.description) await type(S.description, meta.description);
    const radio = page.locator(S.notForKids).first();
    await radio.scrollIntoViewIfNeeded();
    await radio.click();
    if ((await radio.getAttribute('aria-checked')) !== 'true') throw new Error('could not tick "not made for kids"');
    if (meta.tags.length) {
      try {
        await page.locator(S.showMore).first().click();
        await page.waitForTimeout(1500);
        const tags = page.locator(S.tags).first();
        await tags.scrollIntoViewIfNeeded();
        await tags.click();
        await page.keyboard.insertText(meta.tags.join(',') + ',');
        await page.waitForTimeout(800);
      } catch (e) { console.log('WARNING: could not add tags (continuing without them):', e.message.split('\n')[0]); }
    }
    for (let i = 0; i < 40 && !id; i++) {       // the link appears once YouTube assigns the id
      for (const h of await page.locator(S.link).evaluateAll((as) => as.map((a) => a.href || a.textContent))) { id = id || idFrom(h); }
      if (!id) await page.waitForTimeout(1500);
    }
    console.log('id in the dialog:', id);
    if (await step('next')) return result({ ok: true, stage: STOP, stopped: true, id });

    for (let i = 0; i < 3; i++) {               // Details -> Video elements -> Checks -> Visibility
      const next = page.locator(S.next).first();
      await next.waitFor({ state: 'visible', timeout: 30000 });
      if ((await next.getAttribute('aria-disabled')) === 'true') {
        const err = (await page.locator(S.error).allInnerTexts().catch(() => [])).join(' ').trim();
        throw new Error('Next is disabled' + (err ? ': ' + err.slice(0, 150) : ''));
      }
      await next.click();
      await page.waitForTimeout(2000);
    }
    if (await step('visibility')) return result({ ok: true, stage: STOP, stopped: true, id });

    const priv = page.locator(S.private).first();
    await priv.waitFor({ state: 'visible', timeout: 30000 });
    await priv.click();
    await page.waitForTimeout(800);
    if ((await priv.getAttribute('aria-checked')) !== 'true') throw new Error('could not choose Private');
    if (await step('progress')) return result({ ok: true, stage: STOP, stopped: true, id });

    // wait for the upload itself (processing can continue after the dialog closes)
    let text = '';
    for (let i = 0; i < 360; i++) {
      text = (await page.locator(S.progress).first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
      if (DONE_RE.test(text) && !/uploading/i.test(text)) break;
      if (/error|failed|daily upload limit/i.test(text)) throw new Error('YouTube: ' + text.slice(0, 150));
      await page.waitForTimeout(5000);
    }
    console.log('progress:', text);
    if (!DONE_RE.test(text)) throw new Error('upload did not finish in 30 min: ' + text.slice(0, 100));
    if (await step('save')) return result({ ok: true, stage: STOP, stopped: true, id });

    const save = page.locator(S.save).first();
    if ((await save.getAttribute('aria-disabled')) === 'true') throw new Error('Save is disabled');
    await save.click();
    await page.waitForTimeout(6000);
    await shot(page, 'upload_saved');
    const close = page.locator(S.close).first();
    if (await close.isVisible().catch(() => false)) await close.click().catch(() => {});
    stage = 'link';
    if (!id) {                                  // fallback: find the new private video by its exact title
      await page.goto(`https://studio.youtube.com/channel/${CHANNEL.id}/videos/short`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.locator('ytcp-video-row').first().waitFor({ timeout: 45000 });
      await page.waitForTimeout(4000);
      const rows = await page.locator('ytcp-video-row').evaluateAll((rs) => rs.map((r) => {
        const a = r.querySelector('a#thumbnail-anchor, a[href*="/video/"]');
        return { href: a ? a.getAttribute('href') : '', title: ((r.querySelector('#video-title') || {}).textContent || '').trim(),
          vis: ((r.querySelector('.tablecell-visibility') || {}).innerText || '').trim() };
      }));
      const mine = rows.filter((f) => f.title === meta.title && /private|draft/i.test(f.vis));
      if (mine.length === 1) id = idFrom(mine[0].href);
      console.log('id from the list:', id, `(${mine.length} matches)`);
    }
    if (!id) throw new Error('the video was saved but its id could not be read (look it up in Studio by title)');
    stage = 'done';
    result({ ok: true, id, stage });
  } catch (e) {
    console.error('ERROR', e.message);
    await shot(page, 'upload_error');
    result({ ok: false, stage, id, error: String(e.message).split('\n')[0].slice(0, 300) });
    process.exitCode = 1;
  } finally {
    await ctx.close().catch(() => {});
  }
})();
