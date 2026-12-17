import {readFile} from 'node:fs/promises';
// The two-laptop test for the poll, with three browsers: a host and two students, all live.
// Creates a throwaway host account and anonymous students in the Supabase project from .env.local.
import {test, expect, type Page} from '@playwright/test';

const run = Date.now().toString(36);

async function joinAs(page: Page, code: string, nickname: string) {
  await page.goto('/');
  await page.getByLabel('Join code').fill(code);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByRole('button', {name: 'Join'}).click();
  await expect(page.getByText(`Playing as ${nickname}`)).toBeVisible();
}

// SHOT=<folder> npm run test:e2e saves screenshots of the host's screen along the way, for checking layouts by eye.
const shot = async (page: Page, name: string) => { if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/${name}.png`}); };

// Smoothness check: record every layout shift (content jumping) that wasn't caused by a click or key press.
type Shift = {value: number; nodes: string[]};
async function newPage(browser: import('@playwright/test').Browser) {
  const page = await (await browser.newContext()).newPage();
  page.on('console', m => { if (m.type() === 'error') console.log('console error:', m.text().slice(0, 400)); });
  page.on('pageerror', e => console.log('page error:', e.message.slice(0, 400)));
  await page.addInitScript(() => {
    const w = window as unknown as {__shifts: Shift[]};
    w.__shifts = [];
    new PerformanceObserver(list => {
      type Source = {node?: Element; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly};
      for (const e of list.getEntries() as unknown as {value: number; hadRecentInput: boolean; sources?: Source[]}[]) {
        if (!e.hadRecentInput) w.__shifts.push({value: e.value, nodes: (e.sources ?? []).map(s =>
          `${s.node?.nodeName}.${s.node?.className} "${s.node?.textContent?.slice(0, 30)}" ${s.previousRect.x},${s.previousRect.y}→${s.currentRect.x},${s.currentRect.y}`)});
      }
    }).observe({type: 'layout-shift', buffered: true});
  });
  return page;
}
const shifts = (page: Page) => page.evaluate(() => (window as unknown as {__shifts: Shift[]}).__shifts);

// A 1×1 PNG, for the question-picture upload.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const bar = (page: Page, choice: string) => page.getByRole('listitem', {name: new RegExp(`^${choice}: `)});

test('host runs a quiz; students follow live and their votes appear live', async ({browser}) => {
  const host = await newPage(browser);
  const sam = await newPage(browser);
  const kim = await newPage(browser);

  // Host signs up (the same accounts work on the Kanban board) and builds a two-question quiz:
  // a scored, timed question and an untimed opinion poll.
  await host.goto('/login');
  await host.getByRole('button', {name: 'New here? Create an account'}).click();
  await host.getByLabel('Your name').fill('Host Test');
  await host.getByLabel('Email').fill(`host-${run}@poll-test.dev`);
  await host.getByLabel('Password').fill(`pw-${crypto.randomUUID()}`);
  await host.getByRole('button', {name: 'Create account'}).click();
  await host.getByPlaceholder('Quiz title').fill(`Check-in ${run}`);
  await host.getByRole('button', {name: 'Create quiz'}).click();
  // The True / False preset fills in the two choices (the real questions below overwrite them).
  await host.getByRole('button', {name: 'Make it True / False'}).click();
  await expect(host.getByLabel('Choices, one per line (2 to 6)')).toHaveValue('True\nFalse');
  await expect(host.getByLabel('Correct answer').locator('option')).toHaveText(['None: opinion poll, no points', 'A. True', 'B. False']);
  for (const [prompt, choices, correct, limit] of [
    ['Favorite stack?', 'Supabase\nFirebase', 'A. Supabase', '30 seconds'],
    ['Ready for the demo?', 'Yes\nAlmost\nNo', 'None: opinion poll, no points', 'No limit'],
  ]) {
    await host.getByLabel('Question', {exact: true}).fill(prompt);
    await host.getByLabel('Choices, one per line (2 to 6)').fill(choices);
    await host.getByLabel('Correct answer').selectOption({label: correct});
    await host.getByLabel('Time limit').selectOption({label: limit});
    if (prompt === 'Favorite stack?') {   // a picture, uploaded to Supabase Storage
      await host.getByLabel('Picture (optional, up to 5 MB)').setInputFiles({name: 'logos.png', mimeType: 'image/png', buffer: PNG});
      await host.getByLabel('Describe the picture, for students using a screen reader').fill('Two database logos');
    }
    await host.getByRole('button', {name: 'Add question'}).click();
    await expect(host.getByText(prompt)).toBeVisible();
  }
  // An open question: students type a word or two, and the host sees a word cloud.
  await host.getByLabel('Question', {exact: true}).fill('One word for this class?');
  await host.getByLabel('Question type').selectOption('open');
  await expect(host.getByLabel('Choices, one per line (2 to 6)')).toHaveCount(0);
  await host.getByLabel('Time limit').selectOption({label: 'No limit'});
  await host.getByRole('button', {name: 'Add question'}).click();
  await expect(host.getByText('Open answer, word cloud')).toBeVisible();
  // A last scored question, so the leaderboard has an earlier order to compare against.
  await host.getByLabel('Question', {exact: true}).fill('Which one is a database?');
  await host.getByLabel('Question type').selectOption('choice');
  await host.getByLabel('Choices, one per line (2 to 6)').fill('Postgres\nPhotoshop');
  await host.getByLabel('Correct answer').selectOption({label: 'A. Postgres'});
  await host.getByLabel('Time limit').selectOption({label: 'No limit'});
  await host.getByRole('button', {name: 'Add question'}).click();
  await expect(host.getByText('Which one is a database?')).toBeVisible();
  await shot(host, 'builder');
  await host.getByRole('button', {name: 'Start session'}).click();
  const code = (await host.locator('p.code').textContent())!.trim();
  expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);

  // Students join with code + nickname, no account; the host's lobby updates live.
  await joinAs(sam, code.toLowerCase(), 'Sam');
  await joinAs(kim, code, 'Kim');
  await expect(host.getByRole('heading', {name: '2 people have joined'})).toBeVisible();
  await expect(sam.getByText('Waiting for the host')).toBeVisible();
  await shot(host, 'lobby');

  // The host removes a prankster: their phone leaves the session, and they can't rejoin.
  const prank = await (await browser.newContext()).newPage();
  await joinAs(prank, code, 'Prank');
  await expect(host.getByRole('heading', {name: '3 people have joined'})).toBeVisible();
  host.once('dialog', dialog => void dialog.accept());
  await host.getByRole('button', {name: 'Remove Prank'}).click();
  await expect(host.getByRole('heading', {name: '2 people have joined'})).toBeVisible();
  await expect(prank.getByText('You aren’t in this session yet.')).toBeVisible();
  await prank.goto('/');
  await prank.getByLabel('Join code').fill(code);
  await prank.getByLabel('Nickname').fill('Nice');
  await prank.getByRole('button', {name: 'Join'}).click();
  await expect(prank.getByText('The host removed you from this session')).toBeVisible();

  // Host opens question 1: both phones follow with no refresh.
  await host.getByRole('button', {name: 'Start first question'}).click();
  await expect(sam.getByRole('heading', {name: 'Favorite stack?'})).toBeVisible();
  await expect(kim.getByRole('heading', {name: 'Favorite stack?'})).toBeVisible();
  // The question's picture shows on the projector and the phones, and it really loads from Storage.
  for (const page of [host, sam]) {
    const picture = page.getByRole('img', {name: 'Two database logos'});
    await expect(picture).toBeVisible();
    await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
  }
  await expect(sam.getByRole('timer')).toBeVisible();
  await expect(host.getByRole('timer')).toBeVisible();

  // A scored question keeps the chart hidden until the answer is shown, so nobody copies the crowd;
  // the count of who has voted still updates live. One vote each: the other buttons lock.
  await sam.getByRole('button', {name: 'Supabase'}).click();
  await expect(host.getByText('1 of 2 voted')).toBeVisible();
  await expect(bar(host, 'Supabase')).toHaveAccessibleName('Supabase: votes hidden');
  await expect(host.locator('.bar-count')).toHaveText(['?', '?']);
  await expect(sam.getByText('Vote counted')).toBeVisible();
  await shot(host, 'progress');
  // Projector mode: full screen with bigger type, and back.
  await host.getByRole('button', {name: 'Full screen'}).click();
  await expect(host.locator('main.presenting')).toBeVisible();
  await shot(host, 'presenting');
  await host.getByRole('button', {name: 'Exit full screen'}).click();
  await expect(host.locator('main.presenting')).toHaveCount(0);
  await expect(sam.getByRole('button', {name: 'Firebase'})).toBeDisabled();

  // When everyone has voted, the answer shows by itself: on the projector and on each phone, with points.
  await kim.getByRole('button', {name: 'Supabase'}).click();
  await expect(bar(host, 'Supabase')).toHaveAccessibleName('Supabase: 2 votes, correct answer');
  await expect(host.getByText('2 of 2 voted, voting closed')).toBeVisible();
  await expect(sam.getByText(/^Correct! You’re 1st|^Correct! You’re 2nd/)).toBeVisible();
  await expect(sam.locator('.verdict-screen')).toContainText(/Correct!.*points/);   // the full-screen verdict, with the score counting up
  await shot(sam, 'phone-verdict');
  // The host can put the standings so far on the projector, then go back.
  await host.getByRole('button', {name: 'Show leaderboard'}).click();
  await expect(host.getByRole('listitem', {name: /^1st: (Sam|Kim), [\d,]+ points$/})).toBeVisible();
  const leader = (await host.getByRole('listitem', {name: /^1st: /}).getAttribute('aria-label'))!.match(/^1st: (\w+)/)![1];
  const trailer = leader === 'Sam' ? 'Kim' : 'Sam';
  await expect(host.locator('.ranking .move:not(:empty)')).toHaveCount(0);   // nothing earlier to compare with
  await host.getByRole('button', {name: 'Back to the question'}).click();
  await expect(host.getByText('2 of 2 voted, voting closed')).toBeVisible();
  await expect(sam.getByRole('button', {name: /Supabase/})).toHaveAttribute('aria-pressed', 'true');

  // A refresh doesn't give a second vote.
  await sam.reload();
  await expect(sam.locator('.verdict-screen')).toContainText('Correct!');
  await expect(sam.getByRole('button', {name: 'Firebase'})).toBeDisabled();

  await host.getByRole('button', {name: 'Next question'}).click();
  await expect(kim.getByRole('heading', {name: 'Ready for the demo?'})).toBeVisible();
  await kim.getByRole('button', {name: 'Almost'}).click();
  await expect(bar(host, 'Almost')).toHaveAccessibleName('Almost: 1 vote');

  // An opinion poll has no answer: the host closes voting, and late votes are refused.
  await host.getByRole('button', {name: 'Close voting'}).click();
  await expect(sam.getByText('Voting closed')).toBeVisible();
  await expect(sam.getByRole('button', {name: 'Yes'})).toBeDisabled();

  // Open question: answers are grouped ignoring case, and the cloud fills in live.
  await host.getByRole('button', {name: 'Next question'}).click();
  await expect(sam.getByRole('heading', {name: 'One word for this class?'})).toBeVisible();
  await sam.getByLabel('Your answer').fill('Fun');
  await sam.getByRole('button', {name: 'Send'}).click();
  await expect(sam.getByText('You answered “Fun”.')).toBeVisible();
  await expect(host.getByRole('listitem', {name: 'Fun: 1'})).toBeVisible();
  await kim.getByLabel('Your answer').fill('  fun ');
  await kim.getByRole('button', {name: 'Send'}).click();
  await expect(host.getByRole('listitem', {name: 'Fun: 2'})).toBeVisible();
  await expect(host.getByText('2 of 2 answered, voting closed')).toBeVisible();

  // The host can take an answer off the projector; it stays hidden after a reload, and can come back.
  await host.getByRole('button', {name: 'Hide “Fun”'}).click();
  await expect(host.getByRole('listitem', {name: 'Fun: 2'})).toHaveCount(0);
  await host.reload();
  await expect(host.getByRole('button', {name: 'Show 1 hidden answer'})).toBeVisible();
  await expect(host.getByRole('listitem', {name: 'Fun: 2'})).toHaveCount(0);
  await host.getByRole('button', {name: 'Show 1 hidden answer'}).click();
  await expect(host.getByRole('listitem', {name: 'Fun: 2'})).toBeVisible();

  // The last question: the student in 2nd gets it right and the leader doesn't, so they swap places.
  await host.getByRole('button', {name: 'Next question'}).click();
  await expect(sam.getByRole('heading', {name: 'Which one is a database?'})).toBeVisible();
  await (leader === 'Sam' ? sam : kim).getByRole('button', {name: 'Photoshop'}).click();
  await (leader === 'Sam' ? kim : sam).getByRole('button', {name: 'Postgres'}).click();
  await expect(host.getByText('2 of 2 voted, voting closed')).toBeVisible();
  await host.getByRole('button', {name: 'Show leaderboard'}).click();
  // It opens in the old order, then the rows glide into the new one and arrows show who moved.
  await expect(host.getByRole('listitem', {name: new RegExp(`^1st: ${trailer}, `)})).toBeVisible();
  await expect(host.locator('.ranking .move.up.shown')).toHaveText('▲1');
  await expect(host.locator('.ranking .move.down.shown')).toHaveText('▼1');
  await host.waitForTimeout(900);   // let the glide and the arrows' fade finish
  await shot(host, 'leaderboard');
  await host.getByRole('button', {name: 'Back to the question'}).click();

  // Nothing on the projector or the phones jumped around while the quiz ran.
  for (const [who, page] of [['host', host], ['sam', sam], ['kim', kim]] as const) {
    const list = await shifts(page);
    console.log(`layout shift ${who}: ${list.reduce((a, s) => a + s.value, 0).toFixed(4)}`, JSON.stringify(list));
  }

  // Finishing ends the session everywhere and shows saved results.
  await host.getByRole('button', {name: 'Finish and show results'}).click();
  await expect(host.getByRole('heading', {name: 'Results'})).toBeVisible();

  // The podium: faster right answers score more.
  await expect(host.getByRole('listitem', {name: /^1st: (Sam|Kim), [\d,]+ points$/})).toBeVisible();
  await expect(host.getByRole('listitem', {name: /^(1st|2nd): (Sam|Kim), [\d,]+ points$/})).toHaveCount(2);
  await expect(sam.getByText(/You finished (1st|2nd) of 2 with [\d,]+ points/)).toBeVisible();
  await host.waitForTimeout(3800);   // the drumroll: 3rd, 2nd, then 1st with chalk dust
  await shot(host, 'podium');
  await shot(sam, 'phone-podium');

  // The teacher downloads every answer as a CSV for their gradebook.
  const [download] = await Promise.all([host.waitForEvent('download'), host.getByRole('button', {name: 'Download results (CSV)'}).click()]);
  expect(download.suggestedFilename()).toMatch(/^Check-in \w+ results \d{4}-\d{2}-\d{2}\.csv$/);
  const csv = await readFile(await download.path(), 'utf8');
  expect(csv).toContain('"Question","Question text","Student","Answer","Correct","Seconds to answer","Final score","Place"');
  expect(csv).toMatch(/"1","Favorite stack\?","Kim","Supabase","Yes","[\d.]+","\d+","[12]"/);
  expect(csv).toMatch(/"2","Ready for the demo\?","Kim","Almost","","[\d.]*","\d+","[12]"/);
  expect(csv).toMatch(/"3","One word for this class\?","Kim","fun","",/);

  // Everyone has a way out: students back to the join page, the host back to their quizzes.
  await kim.getByRole('link', {name: 'Join another quiz'}).click();
  await expect(kim.getByLabel('Join code')).toBeVisible();
  await host.getByRole('link', {name: 'Back to your quizzes'}).click();
  await expect(host.getByRole('heading', {name: 'Your quizzes'})).toBeVisible();

  // Past sessions are saved: they're listed on the host home page and their results reopen.
  await host.goto('/host');
  await host.getByRole('link', {name: 'Results'}).first().click();
  await expect(bar(host, 'Supabase')).toHaveAccessibleName('Supabase: 2 votes, correct answer');
  await expect(bar(host, 'Almost')).toHaveAccessibleName('Almost: 1 vote');

  // Stats across every run of the quiz: both got question 1 right; question 2 was an opinion poll.
  await host.goto('/host');
  await host.getByRole('listitem').filter({hasText: `Check-in ${run}`}).getByRole('link', {name: 'Edit'}).click();
  await host.getByRole('link', {name: 'How it went'}).click();
  await expect(host.getByText('Run 1 time, 2 students in all.')).toBeVisible();
  await expect(host.getByRole('row', {name: /^1\. Favorite stack\? 2 100% [\d.]+ s$/})).toBeVisible();
  await expect(host.getByRole('row', {name: /^2\. Ready for the demo\? 1 Opinion poll/})).toBeVisible();
  await shot(host, 'stats');

  // A run quiz is locked; an editable copy keeps every question and the right answer.
  await host.getByRole('link', {name: 'Back to the quiz'}).click();
  await host.getByRole('button', {name: 'Make an editable copy'}).click();
  await expect(host.getByRole('heading', {name: `Check-in ${run} (copy)`})).toBeVisible({timeout: 20_000});   // several inserts, then a page load
  await expect(host.getByRole('button', {name: /^Move question \d up$/})).toHaveCount(4);
  await expect(host.getByRole('main').locator('li.right-answer')).toHaveText([/^Supabase/, /^Postgres/]);   // Next keeps the old page hidden, so stay in the visible one
});
