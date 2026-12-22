#!/usr/bin/env node
// Makes the 20 pictures in docs/images: 10 in English and the same 10 in Korean (`<name>.ko.png`),
// from the real app and two throwaway vaults of made-up notes.
//
//   node readme-shots.cjs            makes them in .verify-artifacts/readme-shots and compares them with docs/images
//   node readme-shots.cjs --update   the same, then copies all 20 over docs/images
//
// WHERE IT HAS BEEN RUN: only Windows 11 on a Korean system, with app version 1.15.1 in the 1.12.7
// installer. Never on Linux or macOS. Another system, its date format, its fonts or another app
// version gives pictures that look a little different; the script prints the version it ran.
//
// Needs `playwright-core` (`npm i --no-save playwright-core`; no browser download) and, by environment:
//   OBSIDIAN_BIN    the Obsidian executable; on Windows the usual install folder is tried without it
//   OBSIDIAN_ASAR   optional: an `obsidian-<version>.asar` to run in it. An installed Obsidian that
//                   updated itself keeps that file in its data folder. Without it the installer's own version runs.
//   SHOTS_PORT      the first of two free ports (default 9340)
//
// The app gets its own data folder and vault, so it never opens yours; the script stops if it finds another vault.
// Its clock is set to the day the notes are written for, so the pictures do not depend on when it runs.
'use strict';

const { execSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO = path.resolve(__dirname, '../../../..');
const OUT = path.join(REPO, '.verify-artifacts', 'readme-shots');
const IMAGES = path.join(REPO, 'docs', 'images');
const NAMES = ['overview', 'calendar-light', 'calendar-dark', 'move', 'menu', 'move-dialog', 'change-dates', 'add', 'undo', 'settings'];
const LANGS = ['en', 'ko'];
const NOW = '2026-12-22T10:00:00';
const WIN = process.platform === 'win32';
const PORT = Number(process.env.SHOTS_PORT || 9340);
const BIN = process.env.OBSIDIAN_BIN || (WIN ? path.join(process.env.LOCALAPPDATA, 'Programs', 'Obsidian', 'Obsidian.exe') : '');
const ASAR = process.env.OBSIDIAN_ASAR;
const PLUGIN = '.obsidian/plugins/sidebar-calendar';
const CALENDAR = '.workspace-leaf-content[data-type="sidebar-calendar-view"]';
// Off, so the window shows little besides the note and the calendar.
const CORE_OFF = ['word-count', 'backlink', 'outgoing-link', 'tag-pane', 'outline', 'properties', 'sync', 'editor-status', 'bookmarks', 'graph', 'canvas', 'footnotes'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fileOf = (name, lang) => `${name}${lang === 'ko' ? '.ko' : ''}.png`;

function die(msg) {
	console.error(`readme-shots: ${msg}`);
	process.exit(1);
}

/** The vault's words and notes. Everything here is made up; keep it so, since the pictures are public. */
function content(lang) {
	const t = (en, ko) => (lang === 'ko' ? ko : en);
	const [work, home] = [t('Work', '업무'), t('Personal', '개인')];
	return {
		t,
		vault: t('My notes', '내 노트'),
		folder: t('Daily', '일일 노트'),
		template: t('Templates/Daily', '템플릿/일일 노트'),
		work,
		home,
		// By day of December 2026.
		notes: {
			'01': `# ${work}\n- [x] ${t('Conference trip', '부산 출장')} ~12-04\n`,
			'07': `# ${home}\n- [x] ${t('Family visit', '부모님 댁')} ~12-08\n`,
			'09': `# ${work}\n- [x] ${t('Quarterly report', '분기 보고서')}\n## To do\n- [x] ${t('Send invoices', '견적서 보내기')}\n`,
			'14': `# ${work}\n- [ ] ${t('Product launch prep', '신제품 출시 준비')} ~12-18\n# ${home}\n- [ ] ${t('19:00 Dinner with Mina', '19:00 저녁 약속')}\n`,
			'16': `# ${work}\n- [ ] ${t('10:00 Design review', '10:00 디자인 리뷰')}\n- [ ] ${t('14:00 Client call', '14:00 고객 통화')}\n- [ ] ${t('16:00 Planning', '16:00 기획 회의')}\n- [ ] ${t('17:30 Retro', '17:30 회고')}\n`,
			'21': `# ${work}\n- [ ] ${t('Sprint planning', '주간 계획')}\n## To do\n- [ ] ${t('Review pull requests', 'PR 리뷰하기')}\n`,
			'22': `# ${work}\n- [ ] ${t('11:00 Team sync', '11:00 팀 회의')}\n- [ ] ${t('Write release notes', '릴리스 노트 쓰기')} ~12-23\n## To do\n- [x] ${t('Reply to Sam', '메일 답장')}\n\n# ${home}\n## To do\n- [ ] ${t('Buy groceries', '장보기')}\n`,
			'24': `# ${home}\n- [ ] ${t('Winter holiday', '겨울 휴가')} ~12-29\n`,
		},
	};
}

/** Runs in the app before its own code: moves its clock so that it starts at `now`. */
function setClock(now) {
	const RealDate = Date;
	const shift = new RealDate(now).getTime() - RealDate.now();
	window.Date = class extends RealDate {
		constructor(...args) {
			if (args.length === 0) super(RealDate.now() + shift);
			else super(...args);
		}
		static now() {
			return RealDate.now() + shift;
		}
	};
}

async function shoot(chromium, lang, port, temp) {
	const { t, vault: name, folder, template, work, home, notes } = content(lang);
	const vault = path.join(temp, lang, name);
	const data = path.join(temp, lang, 'app-data');
	const write = (rel, text) => {
		const file = path.join(vault, rel);
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, text);
	};
	for (const f of ['main.js', 'manifest.json', 'styles.css']) write(`${PLUGIN}/${f}`, fs.readFileSync(path.join(REPO, f)));
	write('.obsidian/community-plugins.json', '["sidebar-calendar"]');
	write('.obsidian/core-plugins.json', JSON.stringify({ 'daily-notes': true, 'file-explorer': true, ...Object.fromEntries(CORE_OFF.map((id) => [id, false])) }));
	write('.obsidian/daily-notes.json', JSON.stringify({ folder, format: 'YYYY-MM-DD', template }));
	write(`${PLUGIN}/data.json`, JSON.stringify({
		settingsLanguage: lang,
		weekStart: 0,
		kinds: [{ name: work, enabled: true, color: 'blue' }, { name: home, enabled: true, color: 'green' }],
		templateH1s: [work, home],
	}));
	write(`${template}.md`, `# ${work}\n\n# ${home}\n`);
	for (const [day, text] of Object.entries(notes)) write(`${folder}/2026-12-${day}.md`, text);
	fs.mkdirSync(data, { recursive: true });
	if (ASAR) fs.copyFileSync(ASAR, path.join(data, path.basename(ASAR)));
	fs.writeFileSync(path.join(data, 'obsidian.json'), JSON.stringify({ vaults: { abcdef0123456789: { path: vault, ts: Date.now(), open: true } }, updateDisabled: true }));

	const app = spawn(BIN, [`--user-data-dir=${data}`, `--remote-debugging-port=${port}`, '--force-device-scale-factor=2', '--disable-backgrounding-occluded-windows'], { stdio: 'ignore' });
	app.on('error', () => {});
	let browser;
	try {
		for (let i = 0; i < 60 && !browser; i++) {
			await sleep(400);
			browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null);
		}
		if (!browser) throw new Error(`Obsidian did not answer on port ${port}`);
		const pages = () => browser.contexts().flatMap((c) => c.pages());
		let page;
		const ready = async () => {
			for (let i = 0; i < 80; i++) {
				page = pages().find((p) => p.url().startsWith('app://'));
				if (page && (await page.evaluate(() => !!window.app?.workspace?.layoutReady).catch(() => false))) return;
				await sleep(300);
			}
			throw new Error('the vault did not open');
		};
		await ready();
		const opened = await page.evaluate(() => app.vault.adapter.basePath);
		if (path.resolve(opened) !== path.resolve(vault)) throw new Error(`another vault is open: ${opened}`);

		await page.addInitScript(setClock, NOW);
		await page.evaluate((l) => localStorage.setItem('language', l), lang);
		await page.reload();
		await sleep(1500);
		await ready();
		const today = await page.evaluate(() => moment().format('YYYY-MM-DD'));
		if (today !== NOW.slice(0, 10)) throw new Error(`the app's clock says ${today}`);
		const version = (await page.evaluate(() => document.title)).match(/Obsidian ([\d.]+)/)?.[1] ?? 'unknown';

		await page.evaluate(async () => {
			await app.plugins.setEnable(true);
			await app.plugins.loadManifests();
			await app.plugins.enablePlugin('sidebar-calendar');
		});
		await sleep(1500);
		await page.evaluate(() => document.querySelectorAll('.modal-container .modal-bg').forEach((bg) => bg.click()));
		await page.evaluate(() => {
			require('@electron/remote').getCurrentWindow().setSize(960, 1000);
			app.changeTheme('moonstone');
			app.workspace.leftSplit.collapse();
			app.workspace.rightSplit.expand();
			app.workspace.rightSplit.setSize(350);
			app.commands.executeCommandById('sidebar-calendar:open-view');
		});
		await page.evaluate(async (file) => {
			const leaf = app.workspace.getLeavesOfType('markdown')[0] ?? app.workspace.getLeaf(false);
			await leaf.openFile(app.vault.getFileByPath(file));
			app.workspace.setActiveLeaf(leaf, { focus: true });
		}, `${folder}/2026-12-22.md`);
		await sleep(1200);

		/** The theme the next picture is to be in: `moonstone` is light, `obsidian` dark. */
		let look = 'moonstone';
		const inLook = () => page.evaluate((cls) => document.body.hasClass(cls), look === 'obsidian' ? 'theme-dark' : 'theme-light');
		const shot = async (shown, selector) => {
			if (!(await inLook())) throw new Error(`${shown} would be in the wrong theme`);
			const file = path.join(OUT, fileOf(shown, lang));
			// The app dims its title bar while another window has the focus, as the other language's may.
			await page.evaluate(() => document.body.addClass('is-focused'));
			await sleep(300);
			await (selector ? page.locator(selector).first() : page).screenshot({ path: file });
		};
		const day = (d) => `.sidebar-calendar__day[data-date="2026-12-${d}"]`;
		const bar = (d, line) => `.sidebar-calendar__bar[data-event="${folder}/2026-12-${d}.md:${line}"]`;
		/** Where a day's number is, which no bar covers. */
		const onNumber = { position: { x: 20, y: 10 } };
		/** Off the calendar, so no tooltip covers it. */
		const park = async () => {
			await page.mouse.move(300, 900);
			await sleep(500);
		};
		const middle = async (selector) => {
			const box = await page.locator(selector).first().boundingBox();
			return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
		};
		const dragTo = async (from, to) => {
			const a = await middle(from);
			const b = await middle(to);
			await page.mouse.move(a.x, a.y);
			await page.mouse.down();
			await page.mouse.move(b.x, b.y + 10, { steps: 12 });
			await sleep(300);
		};
		const theme = async (id) => {
			look = id;
			// The app reads its settings file back after it saves it, which can undo a change made meanwhile.
			for (let i = 0; i < 5; i++) {
				await page.evaluate((to) => app.changeTheme(to), id);
				await sleep(1500);
				if (await inLook()) return;
			}
			throw new Error(`the theme did not change to ${id}`);
		};
		const openMenu = async (selector) => {
			await page.locator(selector).first().click({ button: 'right' });
			await sleep(400);
		};
		const choose = async (title) => {
			await page.locator('.menu .menu-item', { hasText: title }).first().click();
			await sleep(500);
		};
		const escape = async () => {
			await page.keyboard.press('Escape');
			await sleep(300);
		};

		await park();
		await shot('overview');
		await shot('calendar-light', CALENDAR);
		await theme('obsidian');
		await shot('calendar-dark', CALENDAR);
		await theme('moonstone');

		await dragTo(bar('21', 1), day('25'));
		await shot('move', CALENDAR);
		await page.keyboard.press('Escape');
		await page.mouse.up();
		await sleep(400);

		await openMenu(bar('22', 2));
		await page.mouse.move(20, 880);
		await sleep(300);
		await shot('menu', '.menu');
		await choose(t('Move to date', '다른 날짜로 옮기기'));
		await page.locator('.modal-container input[type=date]').fill('2026-12-29');
		await sleep(300);
		await shot('move-dialog', '.modal');
		await escape();

		await openMenu(bar('24', 1));
		await choose(t('Change dates', '날짜 바꾸기'));
		await page.locator('.sidebar-calendar__duration-end').fill('2026-12-30');
		await sleep(300);
		await shot('change-dates', '.modal');
		await escape();

		await page.locator(day('25')).dblclick(onNumber);
		await sleep(500);
		await page.locator('.sidebar-calendar__entry-input').pressSequentially(t('19:00 Christmas dinner', '19:00 크리스마스 저녁'));
		await page.locator(`.sidebar-calendar__kind-btn[data-kind="${home}"]`).click();
		await sleep(300);
		await shot('add', '.modal');
		await escape();

		// A move that is made, for its Undo row.
		await page.locator(day('22')).click(onNumber);
		await sleep(300);
		await dragTo(bar('21', 1), day('23'));
		await page.mouse.up();
		await sleep(900);
		await page.evaluate(() => document.querySelectorAll('.notice').forEach((notice) => notice.click()));
		await park();
		await shot('undo', '.sidebar-calendar__day-list');

		await page.evaluate(() => {
			app.setting.open();
			app.setting.openTabById('sidebar-calendar');
		});
		await sleep(1500);
		// Newer versions open Settings in a window of its own.
		let settings = page.locator('.modal.mod-settings');
		for (const other of pages()) {
			if (other !== page && (await other.locator('.sidebar-calendar-settings').count().catch(() => 0)) > 0) settings = other;
		}
		await settings.screenshot({ path: path.join(OUT, fileOf('settings', lang)) });
		return version;
	} finally {
		await browser?.close().catch(() => {});
		try {
			if (WIN) execSync(`taskkill /PID ${app.pid} /T /F`, { stdio: 'ignore' });
			else app.kill();
		} catch {
			// It is gone already.
		}
	}
}

async function main() {
	const update = process.argv.includes('--update');
	const unknown = process.argv.slice(2).filter((a) => a !== '--update');
	if (unknown.length > 0) die(`unknown argument ${unknown[0]}; only --update is known`);
	if (!BIN || !fs.existsSync(BIN)) die('set OBSIDIAN_BIN to an Obsidian executable');
	if (ASAR && !/^obsidian-[\d.]+\.asar$/.test(path.basename(ASAR))) die('OBSIDIAN_ASAR has to be named obsidian-<version>.asar');
	let chromium;
	try {
		({ chromium } = require('playwright-core'));
	} catch {
		die('run `npm i --no-save playwright-core` in the repo first');
	}
	execSync('npm run build', { cwd: REPO, stdio: ['ignore', 'ignore', 'inherit'] });
	fs.rmSync(OUT, { recursive: true, force: true });
	fs.mkdirSync(OUT, { recursive: true });
	const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'readme-shots-'));
	let versions;
	try {
		// Each has its own app, vault and port, so the two can run side by side.
		const runs = await Promise.allSettled(LANGS.map((lang, i) => shoot(chromium, lang, PORT + i, temp)));
		const failed = runs.find((run) => run.status === 'rejected');
		if (failed) throw failed.reason;
		versions = runs.map((run) => run.value);
	} finally {
		await sleep(1000);
		// The app may hold a file for a moment after it closed.
		fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
	}
	console.log(`readme-shots: Obsidian ${[...new Set(versions)].join(', ')} on ${process.platform}; pictures in ${path.relative(REPO, OUT)}`);
	const files = NAMES.flatMap((name) => LANGS.map((lang) => fileOf(name, lang)));
	const missing = files.filter((f) => !fs.existsSync(path.join(OUT, f)));
	if (missing.length > 0) die(`not made: ${missing.join(', ')}; docs/images is as it was`);
	for (const f of files) {
		const old = path.join(IMAGES, f);
		const same = fs.existsSync(old) && fs.readFileSync(old).equals(fs.readFileSync(path.join(OUT, f)));
		console.log(`${same ? 'same bytes' : 'differs   '}  ${f}`);
	}
	if (files.some((f) => !fs.existsSync(path.join(IMAGES, f)) || !fs.readFileSync(path.join(IMAGES, f)).equals(fs.readFileSync(path.join(OUT, f))))) {
		console.log('A picture can differ by one shade in a few pixels between two runs, which no one sees.');
	}
	const others = fs.readdirSync(IMAGES).filter((f) => !files.includes(f));
	if (others.length > 0) console.log(`not made by this script: ${others.join(', ')}`);
	if (!update) {
		console.log('docs/images is as it was. Look at the pictures, then run again with --update to replace them.');
		return;
	}
	for (const f of files) fs.copyFileSync(path.join(OUT, f), path.join(IMAGES, f));
	console.log(`replaced ${files.length} pictures in docs/images`);
}

main().then(() => process.exit(0), (err) => die(err.stack ?? String(err)));
