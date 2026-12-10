#!/usr/bin/env node
// Drives a real Obsidian desktop app with this repo's Sidebar Calendar build, for verification.
// Run `node verify.cjs help` for usage. See ../SKILL.md.
'use strict';

const { execFileSync, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO = path.resolve(__dirname, '../../../..');
const PLUGIN_ID = 'sidebar-calendar';
const VIEW_TYPE = 'sidebar-calendar-view';
const PORT = Number(process.env.VERIFY_PORT || 9333);
const RUN_ID = process.env.VERIFY_RUN_ID || 'default';
const STATE = path.join(os.tmpdir(), 'verify-sidebar-calendar', RUN_ID);
const CACHE = path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'verify-sidebar-calendar');
const ARTIFACTS = path.join(REPO, '.verify-artifacts', RUN_ID);
const VAULT = path.join(STATE, 'vault');
// Obsidian 1.14 opens Settings in its own window; `--settings` targets that window instead of the main one.
const SETTINGS_WINDOW = process.argv.includes('--settings');
const ARGS = process.argv.slice(2).filter((a) => a !== '--settings');

function die(msg) {
	console.error(`verify: ${msg}`);
	process.exit(1);
}

function loadPlaywright() {
	for (const name of ['playwright', 'playwright-core']) {
		try {
			return require(name);
		} catch {
			// try the next one
		}
	}
	die('playwright is not installed. Run `npm i --no-save playwright-core` in the repo (no browser download needed).');
}

// ---------- Obsidian binary ----------

/** Downloads Obsidian's stable amd64 snap once, checks its SHA3-384, and unpacks it. */
function obsidianBinary() {
	if (process.env.OBSIDIAN_BIN) return process.env.OBSIDIAN_BIN;
	if (process.platform !== 'linux') die('set OBSIDIAN_BIN to an Obsidian executable (auto-download is Linux only).');

	const info = JSON.parse(
		execFileSync('curl', [
			'-fsS',
			'-H', 'Snap-Device-Series: 16',
			'https://api.snapcraft.io/v2/snaps/info/obsidian?fields=version,download&architecture=amd64',
		]).toString(),
	);
	const stable = info['channel-map'].find((c) => c.channel.name === 'stable' && c.channel.architecture === 'amd64');
	if (!stable) die('no stable amd64 Obsidian snap found');
	const dir = path.join(CACHE, `obsidian-${stable.version}`);
	const bin = path.join(dir, 'root', 'app', 'obsidian');
	if (fs.existsSync(bin)) return bin;

	fs.mkdirSync(dir, { recursive: true });
	const snap = path.join(dir, 'obsidian.snap');
	console.log(`verify: downloading Obsidian ${stable.version} (${Math.round(stable.download.size / 1e6)} MB)`);
	execFileSync('curl', ['-fsSL', '-o', snap, stable.download.url], { stdio: 'inherit' });
	const hash = crypto.createHash('sha3-384').update(fs.readFileSync(snap)).digest('hex');
	if (hash !== stable.download['sha3-384']) die('Obsidian snap hash mismatch; refusing to run it');
	execFileSync('unsquashfs', ['-q', '-no-progress', '-d', path.join(dir, 'root'), snap], { stdio: 'inherit' });
	fs.rmSync(snap);
	return bin;
}

// ---------- vault fixtures ----------

function pad(n) {
	return String(n).padStart(2, '0');
}

/** Day `d` of the current month as YYYY-MM-DD. All fixtures live in the month that opens by default. */
function day(d) {
	const now = new Date();
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(d)}`;
}

function writeFile(rel, content) {
	const file = path.join(VAULT, rel);
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, content);
}

function seedVault() {
	fs.rmSync(VAULT, { recursive: true, force: true });
	const pluginDir = path.join(VAULT, '.obsidian', 'plugins', PLUGIN_ID);
	fs.mkdirSync(pluginDir, { recursive: true });
	for (const f of ['main.js', 'manifest.json', 'styles.css']) fs.copyFileSync(path.join(REPO, f), path.join(pluginDir, f));
	fs.writeFileSync(path.join(VAULT, '.obsidian', 'community-plugins.json'), JSON.stringify([PLUGIN_ID]));
	fs.writeFileSync(path.join(VAULT, '.obsidian', 'core-plugins.json'), JSON.stringify({ 'daily-notes': true, 'file-explorer': true }));
	fs.writeFileSync(path.join(VAULT, '.obsidian', 'daily-notes.json'), JSON.stringify({ folder: '', format: 'YYYY-MM-DD', template: 'Templates/Daily' }));
	fs.writeFileSync(
		path.join(pluginDir, 'data.json'),
		JSON.stringify(
			{
				weekStart: 0,
				maxLanes: 3,
				plainItems: true,
				kinds: [
					{ name: '업무', enabled: true, color: 'red' },
					{ name: '개인', enabled: true, color: '' },
					{ name: 'Journaling', enabled: false, color: '' },
				],
				lastKind: '',
			},
			null,
			'\t',
		),
	);

	const mm = day(1).slice(5, 7);
	writeFile('Templates/Daily.md', '# 업무\n\n# 개인\n\n# Journaling\nHow was today?\n');
	writeFile(`${day(3)}.md`, '# 개인\n\n## Morning\n- Dentist\n\n# Notes\n- not an entry\n');
	writeFile(`${day(5)}.md`, `# 업무\n- [ ] Summer trip ~${mm}-12\n`);
	writeFile(`${day(8)}.md`, `# 개인\n- Workshop (hobby) ~${mm}-09\n`);
	writeFile(`${day(15)}.md`, 'Existing daily note\n');
	writeFile(`${day(20)}.md`, '# 업무\n- Crowded 1\n- Crowded 2\n- Crowded 3\n- Crowded 4\n  - nested note, not an entry\n');
	writeFile(`${day(22)}.md`, '# 업무\n- [ ] Report\n- [x] Groceries\n\n# Journaling\n- Journal line, not an entry\n');
	writeFile(`${day(27)}.md`, `# 개인\n- [x] Call mom\n- Zoo\n# 업무\n- [ ] Budget ~${mm}-28\n- Memo\n`);
	writeFile(`${day(10)}.md`, '# 개인\n- 18시 기헌이 약속\n## To do\n- [ ] 메리츠증권 자소서 작성\n### Later\n- [ ] Renew passport\n- Plain note, not a to-do\n');
	writeFile(`${day(23)}.md`, `# 개인\n- Quarterly planning workshop with the whole product team ~${mm}-24\n`);
	writeFile(`${day(25)}.md`, '# 업무\n- [x] Paid rent\n- Lunch\n\n# Journaling\n- [ ] Journal task, not read\n');
}

// ---------- process control ----------

function pidFile() {
	return path.join(STATE, 'obsidian.pid');
}

function running() {
	try {
		const pid = Number(fs.readFileSync(pidFile(), 'utf8'));
		process.kill(pid, 0);
		return pid;
	} catch {
		return null;
	}
}

async function connect() {
	const { chromium } = loadPlaywright();
	let browser;
	try {
		browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
	} catch {
		die(`nothing answers on port ${PORT}. Run launch first.`);
	}
	const pages = browser.contexts().flatMap((c) => c.pages());
	let page;
	if (SETTINGS_WINDOW) {
		for (const p of pages) if ((await p.title()).startsWith('Settings')) page = p;
		if (!page) die('no Settings window is open. Open it from the main window first.');
	} else {
		page = pages.find((p) => p.url().startsWith('app://obsidian.md'));
		if (!page) die('connected, but no Obsidian window found');
	}
	return { browser, page };
}

async function launch() {
	if (running()) die(`instance "${RUN_ID}" is already running. Run stop first, or set VERIFY_RUN_ID.`);
	try {
		execFileSync('curl', ['-fsS', `http://127.0.0.1:${PORT}/json/version`], { stdio: 'ignore' });
		die(`port ${PORT} is taken by another process. Set VERIFY_PORT.`);
	} catch {
		// port is free
	}

	console.log('verify: building plugin');
	execFileSync('npm', ['run', 'build'], { cwd: REPO, stdio: ['ignore', 'ignore', 'inherit'] });
	const bin = obsidianBinary();
	seedVault();

	const config = path.join(STATE, 'config');
	fs.mkdirSync(path.join(config, 'obsidian'), { recursive: true });
	fs.writeFileSync(
		path.join(config, 'obsidian', 'obsidian.json'),
		JSON.stringify({ vaults: { verifyvault000001: { path: VAULT, ts: Date.now(), open: true } }, updateDisabled: true }),
	);
	fs.mkdirSync(ARTIFACTS, { recursive: true });

	const args = [bin, '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${PORT}`];
	const cmd = process.env.DISPLAY ? args[0] : 'xvfb-run';
	const cmdArgs = process.env.DISPLAY ? args.slice(1) : ['-a', '-s', '-screen 0 1400x900x24', ...args];
	const log = fs.openSync(path.join(STATE, 'obsidian.log'), 'w');
	const child = spawn(cmd, cmdArgs, {
		env: { ...process.env, XDG_CONFIG_HOME: config },
		detached: true,
		stdio: ['ignore', log, log],
	});
	fs.writeFileSync(pidFile(), String(child.pid));
	child.unref();

	for (let i = 0; i < 60; i++) {
		try {
			execFileSync('curl', ['-fsS', `http://127.0.0.1:${PORT}/json/version`], { stdio: 'ignore' });
			break;
		} catch {
			await new Promise((r) => setTimeout(r, 500));
		}
	}

	const { browser, page } = await connect();
	// First open of a vault with plugins asks whether to trust it. Answer the way a user would.
	const trust = page.getByRole('button', { name: 'Trust author and enable plugins' });
	await trust.waitFor({ timeout: 20_000 }).then(() => trust.click(), () => {});
	await page.waitForFunction((id) => !!app.plugins.plugins[id], PLUGIN_ID, { timeout: 20_000 });
	await page.evaluate((id) => app.commands.executeCommandById(`${id}:open-view`), PLUGIN_ID);
	await page.locator('.sidebar-calendar__weeks').waitFor({ timeout: 10_000 });
	// Tall enough for the whole month and the day list, so the calendar starts outside its one-week view.
	await page.evaluate(() => require('@electron/remote').getCurrentWindow().setSize(1024, 1000));
	await browser.close();
	console.log(`verify: ready. run=${RUN_ID} port=${PORT} vault=${VAULT} artifacts=${ARTIFACTS}`);
}

async function doctor() {
	const pid = running();
	const { browser, page } = await connect();
	const facts = await page.evaluate(
		({ id, view }) => ({
			obsidian: navigator.userAgent.match(/obsidian\/([\d.]+)/)?.[1] ?? 'unknown',
			vaultPath: app.vault.adapter.basePath,
			pluginLoaded: !!app.plugins.plugins[id],
			pluginVersion: app.plugins.manifests[id]?.version ?? null,
			calendarOpen: app.workspace.getLeavesOfType(view).length > 0,
			dailyNotesCore: !!app.internalPlugins.getPluginById('daily-notes')?.enabled,
		}),
		{ id: PLUGIN_ID, view: VIEW_TYPE },
	);
	await browser.close();
	const built = fs.readFileSync(path.join(REPO, 'main.js'));
	const loaded = fs.readFileSync(path.join(VAULT, '.obsidian', 'plugins', PLUGIN_ID, 'main.js'));
	const report = {
		run: RUN_ID,
		port: PORT,
		ownedPid: pid,
		...facts,
		ownVault: facts.vaultPath === VAULT,
		buildMatchesRepo: built.equals(loaded),
	};
	console.log(JSON.stringify(report, null, 2));
	const ok = report.ownedPid && report.ownVault && report.pluginLoaded && report.calendarOpen && report.buildMatchesRepo;
	if (!ok) die('doctor failed; do not drive this instance');
}

/** Runs a JS function body in the Obsidian window (`app` is in scope) and prints its JSON result. */
async function evalJs(code) {
	const { browser, page } = await connect();
	const result = await page.evaluate(`(async () => { ${code} })()`);
	await browser.close();
	console.log(JSON.stringify(result, null, 2));
}

async function act(kind, selector, value, shot) {
	const { browser, page } = await connect();
	const target = page.locator(selector).first();
	await target.waitFor({ timeout: 5_000 });
	console.log(`verify: ${kind} ${selector}`);
	// Titled bars cover the middle of a day cell, so a click there would hit a bar. Users click a
	// day on its number, which no bar covers.
	const onDayNumber = (await target.evaluate((el) => el.matches('.sidebar-calendar__day'))) ? { position: { x: (await target.boundingBox()).width / 2, y: 10 } } : {};
	if (kind === 'fill') {
		// Types like a user so Obsidian's change handlers fire. A date input takes no free typing;
		// Playwright sets it the way the date picker does, firing input and change.
		if ((await target.getAttribute('type')) === 'date') {
			await target.fill(value);
		} else {
			await target.fill('');
			await target.pressSequentially(value);
		}
		await page.waitForTimeout(600);
	} else if (kind === 'select') {
		await target.selectOption(value);
		await page.waitForTimeout(600);
	} else if (kind === 'click') {
		await target.click(onDayNumber);
		await page.waitForTimeout(400);
	} else if (kind === 'rightclick') {
		// A real right button press, so the page sees mousedown, mouseup and contextmenu.
		await target.click({ button: 'right' });
		await page.waitForTimeout(400);
	} else if (kind === 'dblclick') {
		await target.dblclick(onDayNumber);
		await page.waitForTimeout(400);
	} else if (kind === 'drag' || kind === 'drag-cancel') {
		// Real mouse down, moves and up, so the calendar sees the same events a user's drag makes.
		const to = page.locator(value).first();
		const [a, b] = [await target.boundingBox(), await to.boundingBox()];
		const inRangeNow = () => page.$$eval('.sidebar-calendar__day.is-in-range', (cells) => cells.map((c) => c.dataset.date));
		await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
		await page.mouse.down();
		await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
		const result = { inRangeBeforeRelease: await inRangeNow() };
		if (shot) result.screenshot = await saveScreenshot(page, shot, '.mod-right-split');
		if (kind === 'drag-cancel') {
			await page.keyboard.press('Escape');
			result.inRangeAfterEscape = await inRangeNow();
		}
		await page.mouse.up();
		await page.waitForTimeout(400);
		console.log(JSON.stringify(result));
	} else if (kind === 'drag-wheel') {
		// Press on the source, wheel over the calendar while holding, then drop on `to`, which is
		// looked up after the wheel so it can name a day of the month the wheel brought in.
		const [deltaY, toSelector] = value.split('|');
		const a = await target.boundingBox();
		const weeks = await page.locator('.sidebar-calendar__weeks').boundingBox();
		await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
		await page.mouse.down();
		await page.mouse.move(weeks.x + weeks.width / 2, weeks.y + weeks.height / 2, { steps: 8 });
		await page.mouse.wheel(0, Number(deltaY));
		await page.waitForTimeout(500);
		const b = await page.locator(toSelector).first().boundingBox();
		await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
		const result = {
			title: await page.$eval('.sidebar-calendar__title', (t) => t.textContent),
			inRangeBeforeRelease: await page.$$eval('.sidebar-calendar__day.is-in-range', (cells) => cells.map((c) => c.dataset.date)),
			preview: await page.$eval('.sidebar-calendar__drag-preview', (p) => p.textContent).catch(() => null),
		};
		if (shot) result.screenshot = await saveScreenshot(page, shot, '.mod-right-split');
		result.previewBeforeRelease = await page.$$eval('.sidebar-calendar__drag-preview', (p) => p.length);
		await page.mouse.up();
		await page.waitForTimeout(400);
		console.log(JSON.stringify(result));
	} else if (kind === 'hover') {
		// Obsidian shows tooltips after a delay and removes them when the pointer leaves, so read
		// the tooltip here, in the same connection, instead of in a later snapshot.
		await target.hover();
		const tooltip = page.locator('.tooltip').first();
		const text = await tooltip.waitFor({ timeout: 3_000 }).then(() => tooltip.innerText(), () => null);
		console.log(JSON.stringify({ tooltip: text }));
	} else {
		die(`unknown action ${kind}`);
	}
	await browser.close();
}

/**
 * Selects day `n`, which opens its daily note, clicks the live-preview checkbox on the line with
 * `title`, and prints how many ms passed from the click until the day list item's done state and
 * the day's task ring changed.
 */
async function taskLatency(n, title) {
	const date = day(n);
	const { browser, page } = await connect();
	await page.locator(`.sidebar-calendar__day[data-date="${date}"]`).first().click();
	const box = page.locator(`.workspace-leaf.mod-active .markdown-source-view.is-live-preview .cm-line:has-text("${title}") input.task-list-item-checkbox`).first();
	await box.waitFor({ timeout: 5_000 });
	await page.waitForTimeout(500);
	const before = await page.evaluate(({ date, title }) => {
		const root = document.querySelector('.sidebar-calendar');
		const read = () => {
			const item = [...root.querySelectorAll('.sidebar-calendar__event-item')]
				.find((i) => i.querySelector('.sidebar-calendar__event-title')?.textContent?.trim() === title);
			const cell = root.querySelector(`.sidebar-calendar__day[data-date="${date}"]`);
			const slot = [...cell.parentElement.querySelectorAll('.sidebar-calendar__day-number-slot')]
				.find((s) => s.style.gridColumn === cell.style.gridColumn);
			return { done: item ? item.classList.contains('is-done') : null, ring: !!slot?.querySelector('.sidebar-calendar__task-ring') };
		};
		const start = read();
		const probe = { start, clickAt: null, listMs: null, ringMs: null, end: start };
		window.__verifyLatency = probe;
		document.addEventListener('pointerdown', () => { probe.clickAt ??= performance.now(); }, { capture: true, once: true });
		const observer = new MutationObserver(() => {
			if (probe.clickAt === null) return;
			const now = read();
			const ms = Math.round(performance.now() - probe.clickAt);
			if (probe.listMs === null && now.done !== start.done) probe.listMs = ms;
			if (probe.ringMs === null && now.ring !== start.ring) probe.ringMs = ms;
			probe.end = now;
			if (probe.listMs !== null && probe.ringMs !== null) observer.disconnect();
		});
		observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
		window.setTimeout(() => observer.disconnect(), 10_000);
		return start;
	}, { date, title });
	if (before.done === null) die(`no day list item titled "${title}" on ${date}`);
	await box.click();
	await page.waitForFunction(() => window.__verifyLatency.listMs !== null, null, { timeout: 10_000 }).catch(() => {});
	await page.waitForTimeout(300);
	const probe = await page.evaluate(() => window.__verifyLatency);
	await browser.close();
	console.log(JSON.stringify({ date, title, before: probe.start, after: probe.end, listMs: probe.listMs, ringMs: probe.ringMs }));
	if (probe.listMs === null) die('the day list item did not change within 10 s of the click');
}

async function press(key) {
	const { browser, page } = await connect();
	console.log(`verify: press ${key}`);
	await page.keyboard.press(key);
	await page.waitForTimeout(600);
	await browser.close();
}

async function saveScreenshot(page, name, selector) {
	const file = path.join(ARTIFACTS, name.endsWith('.png') ? name : `${name}.png`);
	fs.mkdirSync(path.dirname(file), { recursive: true });
	if (selector) await page.locator(selector).first().screenshot({ path: file });
	else await page.screenshot({ path: file });
	return file;
}

async function screenshot(name, selector) {
	const { browser, page } = await connect();
	const file = await saveScreenshot(page, name, selector);
	await browser.close();
	console.log(file);
}

/** Resizes the right sidebar the way dragging its edge does, and prints the calendar's width. */
async function sidebar(px) {
	const { browser, page } = await connect();
	const widths = await page.evaluate(async (size) => {
		app.workspace.rightSplit.setSize(size);
		await new Promise((r) => setTimeout(r, 400));
		return {
			sidebar: app.workspace.rightSplit.containerEl.getBoundingClientRect().width,
			calendar: document.querySelector('.sidebar-calendar__weeks')?.getBoundingClientRect().width ?? null,
		};
	}, px);
	await browser.close();
	console.log(JSON.stringify(widths));
}

/** Switches the base color scheme like Settings → Appearance → Base color scheme. */
async function theme(mode) {
	if (mode !== 'light' && mode !== 'dark') die('theme needs light or dark');
	const { browser, page } = await connect();
	const body = await page.evaluate(async (name) => {
		app.changeTheme(name);
		await new Promise((r) => setTimeout(r, 400));
		return document.body.className.split(' ').filter((c) => c.startsWith('theme-'));
	}, mode === 'dark' ? 'obsidian' : 'moonstone');
	await browser.close();
	console.log(JSON.stringify({ body }));
}

/** Saves a readable dump of the calendar's state: month, cells, bars (with color), +N, day list. */
async function snapshot(name) {
	const { browser, page } = await connect();
	const state = await page.evaluate(() => {
		const root = document.querySelector('.sidebar-calendar');
		if (!root) return null;
		const text = (el) => el?.textContent?.trim() ?? null;
		/** The dates of the day cells whose number slot holds a match of `selector`. */
		const marked = (selector) => [...root.querySelectorAll(selector)].map((mark) => {
			const slot = mark.closest('.sidebar-calendar__day-number-slot');
			return [...slot.parentElement.querySelectorAll('.sidebar-calendar__day')]
				.find((c) => c.style.gridColumn === slot.style.gridColumn)?.dataset.date;
		});
		return {
			title: text(root.querySelector('.sidebar-calendar__title')),
			weekdays: [...root.querySelectorAll('.sidebar-calendar__weekday')].map(text),
			today: root.querySelector('.sidebar-calendar__day.is-today')?.dataset.date ?? null,
			selected: root.querySelector('.sidebar-calendar__day.is-selected')?.dataset.date ?? null,
			noteDots: marked('.sidebar-calendar__note-dot'),
			taskRings: marked('.sidebar-calendar__task-ring'),
			markRowHeights: [...new Set([...root.querySelectorAll('.sidebar-calendar__note-marks')].map((m) => m.getBoundingClientRect().height))],
			weekHeights: [...new Set([...root.querySelectorAll('.sidebar-calendar__week')].map((w) => w.getBoundingClientRect().height))],
			bars: [...root.querySelectorAll('.sidebar-calendar__bar')].map((b) => ({
				event: b.dataset.event,
				week: [...root.querySelectorAll('.sidebar-calendar__week')].indexOf(b.parentElement),
				column: b.style.gridColumn,
				lane: Number(b.style.gridRow) - 2,
				color: getComputedStyle(b).backgroundColor,
				opacity: getComputedStyle(b).opacity,
				continuedBefore: b.classList.contains('is-continued-before'),
				continuedAfter: b.classList.contains('is-continued-after'),
				text: text(b.querySelector('.sidebar-calendar__bar-title')),
				textClipped: (() => {
					const t = b.querySelector('.sidebar-calendar__bar-title');
					return t ? t.scrollWidth > t.clientWidth : null;
				})(),
				flowing: b.querySelector('.sidebar-calendar__bar-title')?.classList.contains('is-flowing') ?? null,
				linked: b.classList.contains('is-linked'),
				done: b.classList.contains('is-done'),
				handle: !!b.querySelector('.sidebar-calendar__bar-handle.is-end'),
				startHandle: !!b.querySelector('.sidebar-calendar__bar-handle.is-start'),
				height: b.getBoundingClientRect().height,
				width: Math.round(b.getBoundingClientRect().width),
			})),
			more: [...root.querySelectorAll('.sidebar-calendar__more')].map((m) => ({
				week: [...root.querySelectorAll('.sidebar-calendar__week')].indexOf(m.parentElement),
				column: m.style.gridColumn,
				text: text(m),
			})),
			dayList: {
				title: text(root.querySelector('.sidebar-calendar__day-list-title')),
				headerButtons: [...root.querySelectorAll('.sidebar-calendar__day-list-header .clickable-icon')].map((b) => b.getAttribute('aria-label')),
				groups: [...root.querySelectorAll('.sidebar-calendar__day-list-group')].map(text),
				items: [...root.querySelectorAll('.sidebar-calendar__event-item')].map((i) => ({
					event: i.dataset.event,
					marker: i.querySelector('.sidebar-calendar__event-check') ? 'circle' : 'bar',
					hasBar: !!root.querySelector(`.sidebar-calendar__bar[data-event="${CSS.escape(i.dataset.event)}"]`),
					title: text(i.querySelector('.sidebar-calendar__event-title')),
					done: i.classList.contains('is-done'),
					range: text(i.querySelector('.sidebar-calendar__event-range')),
				})),
				empty: [...root.querySelectorAll('.sidebar-calendar__day-list-empty')].map(text),
			},
			compact: root.classList.contains('is-compact'),
			listOnly: app.plugins.plugins['sidebar-calendar'].eventStore.getEvents().filter((e) => !e.onCalendar).map((e) => e.id),
			activeFile: app.workspace.getActiveFile()?.path ?? null,
			cursorLine: app.workspace.activeEditor?.editor?.getCursor().line ?? null,
			modal: text(document.querySelector('.modal-container .modal-title')),
			menu: [...document.querySelectorAll('.menu .menu-item, .menu .menu-separator')].map((i) =>
				i.classList.contains('menu-separator')
					? { separator: true }
					: { title: text(i.querySelector('.menu-item-title')), checked: i.classList.contains('mod-checked') },
			),
		};
	});
	await browser.close();
	if (!state) die('calendar view is not rendered');
	const file = path.join(ARTIFACTS, name.endsWith('.json') ? name : `${name}.json`);
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, JSON.stringify(state, null, 2));
	console.log(JSON.stringify(state, null, 2));
	console.log(file);
}

function groupAlive(pid) {
	try {
		process.kill(-pid, 0);
		return true;
	} catch {
		return false;
	}
}

function signal(pid, sig) {
	try {
		process.kill(-pid, sig); // the process group launch started, never by name
	} catch {
		try {
			process.kill(pid, sig);
		} catch {
			// already gone
		}
	}
}

async function stop() {
	const pid = running();
	if (pid) {
		signal(pid, 'SIGTERM');
		// Obsidian writes its config while shutting down; deleting it before the group exits races that.
		for (let i = 0; i < 50 && groupAlive(pid); i++) await new Promise((r) => setTimeout(r, 100));
		if (groupAlive(pid)) signal(pid, 'SIGKILL');
		for (let i = 0; i < 20 && groupAlive(pid); i++) await new Promise((r) => setTimeout(r, 100));
	}
	fs.rmSync(STATE, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
	console.log(`verify: stopped run=${RUN_ID}. Artifacts kept in ${ARTIFACTS}`);
}

const HELP = `usage: node verify.cjs <command>
  launch                 build plugin, seed a fresh vault, start Obsidian, open the calendar
  doctor                 read-only health check; fails if this run does not own the instance
  eval '<js body>'       run JS in the Obsidian window (app in scope), print the returned JSON
  click '<selector>'     click the first match (CSS or Playwright selector)
  dblclick '<selector>'  double-click the first match
  rightclick '<selector>'  right-click the first match (opens its context menu)
  drag '<from>' '<to>' [shot]  press on the first match of from, drag to the first match of to, release
                         (with shot, saves a screenshot of the sidebar before the release)
  drag-cancel '<from>' '<to>' [shot]  the same, but press Escape before the release
  press <key>            press a key in the focused element (e.g. Enter, Escape)
  hover '<selector>'     hover the first match and print the tooltip it shows
  fill '<selector>' <v>  clear the first match and type v like a user (a date input is set to v, YYYY-MM-DD)
  select '<selector>' <v>  choose option value v in the first matching <select>, like a user
  snapshot <name>        save calendar state as JSON to the artifacts dir
  screenshot <name> [s]  save a PNG of the window (or of the first match of selector s) to the artifacts dir
  drag-wheel <from> '<deltaY>|<to>' [shot]  press on from, wheel over the calendar, drop on to (looked up after the wheel)
  sidebar <px>           resize the right sidebar to px wide and print the sidebar and calendar widths
  theme light|dark       switch the base color scheme
  task-latency <n> <t>   open day n's note, click the checkbox on the line with t, print ms until the list and ring change
  day <n>                print YYYY-MM-DD for day n of the current month
  stop                   stop this run's Obsidian and delete its vault (artifacts are kept)
add --settings to eval/click/hover/fill/select/press/screenshot to act on the Settings window
env: VERIFY_RUN_ID (default "default"), VERIFY_PORT (default 9333), OBSIDIAN_BIN (skip download)`;

(async () => {
	const [cmd, arg, value] = ARGS;
	switch (cmd) {
		case 'launch': return launch();
		case 'doctor': return doctor();
		case 'eval': return evalJs(arg ?? die('eval needs code'));
		case 'click': return act('click', arg ?? die('click needs a selector'));
		case 'dblclick': return act('dblclick', arg ?? die('dblclick needs a selector'));
		case 'rightclick': return act('rightclick', arg ?? die('rightclick needs a selector'));
		case 'drag':
		case 'drag-cancel':
		case 'drag-wheel':
			return act(cmd, arg ?? die(`${cmd} needs a from selector`), value ?? die(`${cmd} needs a to selector`), ARGS[3]);
		case 'press': return press(arg ?? die('press needs a key'));
		case 'hover': return act('hover', arg ?? die('hover needs a selector'));
		case 'fill': return act('fill', arg ?? die('fill needs a selector'), value ?? die('fill needs a value'));
		case 'select': return act('select', arg ?? die('select needs a selector'), value ?? die('select needs a value'));
		case 'snapshot': return snapshot(arg ?? die('snapshot needs a name'));
		case 'screenshot': return screenshot(arg ?? die('screenshot needs a name'), value);
		case 'sidebar': return sidebar(Number(arg ?? die('sidebar needs a width in px')));
		case 'theme': return theme(arg ?? die('theme needs light or dark'));
		case 'task-latency': return taskLatency(Number(arg ?? die('task-latency needs a day')), value ?? die('task-latency needs a title'));
		case 'day': return console.log(day(Number(arg)));
		case 'stop': return stop();
		default: console.log(HELP);
	}
})().catch((e) => die(e.stack || String(e)));
