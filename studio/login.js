// login.js: opens a visible browser with the bot's profile so you can sign in to YouTube Studio once.
// Close the window when Studio shows your channel; the sign-in stays in the profile for the other scripts.
const { open } = require('./lib/browser');
(async () => {
  const { ctx, page } = await open({ headless: false });
  await page.goto('https://studio.youtube.com', { waitUntil: 'domcontentloaded' });
  console.log('Sign in, check that Studio shows your channel, then close the browser window.');
  await new Promise((r) => ctx.on('close', r));
})();
