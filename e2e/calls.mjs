// Calls between several users of the demo, in a real browser with a fake camera.
//
//   npm test                                              only calls between two people
//   LIVEKIT_URL=ws://127.0.0.1:7880 npm test              also the call of a group
//
// Starts its own server and client. Set SCREENSHOTS to a folder to keep pictures.
import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const { LIVEKIT_URL, SCREENSHOTS, CHROMIUM_PATH } = process.env;
const root = path.join(import.meta.dirname, '..');
const [SERVER_PORT, CLIENT_PORT] = [18080, 15173];
const address = `http://localhost:${CLIENT_PORT}`;

const processes = [];
function start(folder, args, env) {
  const child = spawn('node', args, { cwd: path.join(root, folder), env: { ...process.env, ...env }, stdio: ['ignore', 'ignore', 'inherit'] });
  processes.push(child);
}
async function answers(url) {
  for (let i = 0; i < 100; i++) {
    if (await fetch(url).then(({ ok }) => ok, () => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`Nothing answers at ${url}`);
}

process.chdir(await mkdtemp(path.join(tmpdir(), 'chatly-e2e-')));
start('server', ['index.js', '--memory'], { PORT: String(SERVER_PORT) });
start('client', ['node_modules/vite/bin/vite.js', '--port', String(CLIENT_PORT), '--strictPort'], { SERVER_URL: `http://127.0.0.1:${SERVER_PORT}` });

const browser = await chromium.launch({
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--auto-select-desktop-capture-source=Entire screen'],
  ...(CHROMIUM_PATH && { executablePath: CHROMIUM_PATH }),
});
const problems = [];

async function open(hash = '') {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  page.setDefaultTimeout(30_000);
  page.on('pageerror', (error) => problems.push(String(error)));
  await page.goto(address + hash);
  return page;
}
async function signUp(name) {
  const page = await open();
  await page.locator('.auth-card input').first().fill(name);
  await page.locator('.auth-card button[type=submit]').click();
  await page.getByText('🟢 Connected').waitFor();
  return page;
}
const button = (page, title) => page.getByTitle(title, { exact: true });
/** Whether a video on the page shows moving pictures */
const plays = (page, selector) => page.waitForFunction(async (one) => {
  const video = document.querySelector(one);
  if (!video?.videoWidth) return false;
  const before = video.currentTime;
  await new Promise((resolve) => setTimeout(resolve, 500));
  return video.currentTime > before;
}, selector);
const picture = (page, name) => SCREENSHOTS && page.screenshot({ path: path.join(SCREENSHOTS, `${name}.png`) });
async function step(what, action) {
  try {
    await action();
    console.log(`OK: ${what}`);
  } catch (error) {
    throw new Error(`Failed: ${what}`, { cause: error });
  }
}

try {
  await answers(`http://127.0.0.1:${SERVER_PORT}/api/config`);
  await answers(address);
  const [alice, bob, carol] = [await signUp('alice'), await signUp('bob'), await signUp('carol')];

  await step('a video call, with an answer, devices, and hanging up', async () => {
    await alice.locator('.user-list-item', { hasText: 'bob' }).click();
    await button(alice, 'Call bob with video').click();
    await bob.getByText('is calling with video').waitFor();
    await picture(bob, 'incoming');
    await button(bob, 'Answer with video').click();
    for (const page of [alice, bob]) {
      await page.getByText('Connected', { exact: true }).waitFor();
      await plays(page, '.tile.large video');
      await plays(page, '.tile.own video');
    }
    await button(alice, 'Devices').click();
    await alice.getByLabel('Microphone', { exact: true }).selectOption({ index: 1 });
    await picture(alice, 'direct');
    await button(alice, 'Turn off microphone').click();
    await bob.locator('.tile-name', { hasText: '🔇 alice' }).waitFor();
    await button(alice, 'Turn on screen sharing').click();
    await bob.locator('.tile-name', { hasText: "alice's screen" }).waitFor();
    await button(bob, 'Leave the call').click();
    await alice.locator('.call').waitFor({ state: 'detached' });
  });

  await step('declining, and calling someone who is busy', async () => {
    await button(alice, 'Call bob').click();
    await button(bob, 'Decline').click();
    await alice.getByText('Call ended: declined').waitFor();
    await button(alice, 'Call bob').click();
    await button(bob, 'Answer').click();
    await alice.getByText('Connected', { exact: true }).waitFor();
    await carol.locator('.user-list-item', { hasText: 'alice' }).click();
    await button(carol, 'Call alice').click();
    await carol.getByText('Call ended: busy').waitFor();
    await alice.getByText('Missed call from carol').waitFor();
    await button(alice, 'Leave the call').click();
    await bob.locator('.call').waitFor({ state: 'detached' });
  });

  await step('making a group', async () => {
    await alice.getByText('New group').click();
    await alice.getByLabel('Name of the group').fill('Team');
    for (const name of ['bob', 'carol']) await alice.getByRole('checkbox', { name }).check();
    await alice.getByRole('button', { name: 'Create' }).click();
    for (const page of [alice, bob, carol]) await page.locator('.user-list-item', { hasText: 'Team' }).click();
  });

  if (!LIVEKIT_URL) {
    await alice.getByText('Group calls need a LiveKit server').waitFor();
    console.log('Not tried: group calls, which need LIVEKIT_URL');
  } else {
    await step('the call of a group, with everyone in a grid', async () => {
      await button(alice, 'Turn on camera').click(); // In the preview
      await button(alice, 'Turn on microphone').click();
      await plays(alice, '.join-preview video');
      await alice.getByRole('button', { name: 'Start a call' }).click();
      await alice.getByText('1 in the call').waitFor();
      for (const page of [bob, carol]) {
        await page.getByText('In the call: alice').waitFor();
        await button(page, 'Turn on camera').click();
        await button(page, 'Turn on microphone').click();
        await page.getByRole('button', { name: 'Join the call' }).click();
      }
      for (const [page, others] of [[alice, ['bob', 'carol']], [bob, ['alice', 'carol']], [carol, ['alice', 'bob']]]) {
        for (const name of others) await plays(page, `.tile[data-name=${name}] video`);
      }
    });

    await step('pinning, a raised hand, and a reaction', async () => {
      await bob.locator('.tile[data-name=carol]').getByTitle('Pin').click();
      await plays(bob, '.tile.large[data-name=carol] video');
      await button(carol, 'Raise or lower your hand').click();
      await alice.getByText('✋ carol').first().waitFor();
      await button(carol, 'React with 🎉').click();
      await alice.locator('.tile[data-name=carol] .tile-reaction').waitFor();
      await picture(bob, 'pinned');
      await picture(alice, 'group');
    });

    await step('a guest waits until the host lets them in', async () => {
      await alice.getByRole('button', { name: 'Invite a guest' }).click();
      const link = await alice.getByLabel('Link for guests').inputValue();
      const gina = await open(link.slice(link.indexOf('/#')));
      await button(gina, 'Turn on camera').click();
      await gina.getByLabel('Your name').fill('Gina');
      await gina.getByRole('button', { name: 'Ask to join' }).click();
      await gina.getByText('A host will let you in soon').waitFor();
      await picture(gina, 'waiting');
      await alice.getByRole('button', { name: 'Let them in' }).click();
      for (const page of [alice, bob, carol]) {
        await plays(page, '.tile[data-name=Gina] video');
        await page.getByText('guest, not verified').waitFor();
      }
      await plays(gina, '.tile[data-name=bob] video');
      await picture(alice, 'guest');
      await button(alice, 'Remove Gina').click();
      await gina.getByText('You are not in the meeting').waitFor();
    });

    await step('a host mutes, locks, and ends the call', async () => {
      await button(alice, 'Mute bob').click();
      await bob.getByText('A host turned off your microphone').waitFor();
      await alice.locator('.tile-name', { hasText: '🔇 bob' }).waitFor();
      await alice.getByRole('button', { name: 'Lock', exact: true }).click();
      await bob.getByText('🔒').waitFor();
      await alice.getByRole('button', { name: 'End for everyone' }).click();
      for (const page of [alice, bob, carol]) await page.getByText('You are not in the call anymore: closed').waitFor();
    });
  }
  if (problems.length > 0) throw new Error(`Errors in the page: ${problems.join('\n')}`);
} finally {
  await browser.close();
  for (const child of processes) child.kill();
}
