// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
//
// Drives AOSO CUT on a phone: make a project, add a photo and a text, export
// an MP4 and check that it was saved. On CI it connects to the app's WebView
// on an Android emulator (DEVTOOLS_URL); locally it opens APP_URL in Chrome
// with a phone screen and a stand-in for the native plugin.
//
// Usage: DEVTOOLS_URL=http://127.0.0.1:9222 node device-test.mjs <out dir>
//        APP_URL=http://127.0.0.1:38600/ CHROME=/usr/bin/google-chrome node device-test.mjs <out dir>
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import puppeteer from "puppeteer-core";

const outDir = process.argv[2] ?? "device-test-out";
fs.mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log("[device-test]", ...a);
const fail = (msg) => {
	console.error("[device-test] FAIL:", msg);
	process.exitCode = 1;
};

let browser;
let page;
if (process.env.DEVTOOLS_URL) {
	browser = await puppeteer.connect({ browserURL: process.env.DEVTOOLS_URL, defaultViewport: null });
	for (let i = 0; i < 60 && !page; i++) {
		const targets = browser.targets();
		if (i % 10 === 0) log("targets", JSON.stringify(targets.map((t) => [t.type(), t.url()])));
		const target = targets.find((t) => /localhost/.test(t.url()));
		// A WebView page is not always reported as a "page" target.
		if (target) page = (await target.page()) ?? (await target.asPage().catch(() => null));
		if (!page) await sleep(2000);
	}
	if (!page) throw new Error("The app's page did not appear");
} else {
	browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
	page = await browser.newPage();
	await page.emulate({ viewport: { width: 412, height: 915, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36" });
	await page.evaluateOnNewDocument(fs.readFileSync(new URL("./phone-stand-in.js", import.meta.url), "utf8"));
	await page.evaluateOnNewDocument(() => {
		// Like newer Android WebViews: the save and folder dialogs are listed but
		// can't open (cancelled at once). The app must not depend on them.
		window.__pickerCalls = 0;
		const broken = async () => {
			window.__pickerCalls++;
			throw new DOMException("The user aborted a request.", "AbortError");
		};
		Object.defineProperty(window, "showSaveFilePicker", { value: broken, configurable: true });
		Object.defineProperty(window, "showDirectoryPicker", { value: broken, configurable: true });
	});
	// Like some Android WebViews: WebGPU is listed but its canvas does not work.
	if (process.env.BREAK_WEBGPU_CANVAS) {
		await page.evaluateOnNewDocument(() => {
			const original = HTMLCanvasElement.prototype.getContext;
			HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
				return type === "webgpu" ? null : original.call(this, type, ...rest);
			};
		});
	}
	await page.goto(process.env.APP_URL, { waitUntil: "networkidle2" });
}

const errors = [];
const consoleLog = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
	consoleLog.push(`${m.type()}: ${m.text().slice(0, 500)}`);
	if (m.type() === "error") errors.push(m.text().slice(0, 300));
});
await page.evaluate(() => {
	try {
		localStorage.setItem("hasSeenOnboarding", "true");
	} catch {}
});
let shots = 0;
const shot = async (name) => page.screenshot({ path: path.join(outDir, `${String(++shots).padStart(2, "0")}-${name}.png`) }).catch(() => {});
const tap = async (label, scope = "body") => {
	const box = await page.evaluate(
		(label, scope) => {
			const root = document.querySelector(scope) ?? document.body;
			const els = [...root.querySelectorAll("button,a,[role=button],[role=menuitem]")].filter((x) => {
				const r = x.getBoundingClientRect();
				return r.width > 0 && (x.textContent.trim() === label || x.getAttribute("aria-label") === label || x.title === label);
			});
			const el = els[els.length - 1];
			if (!el) return null;
			el.scrollIntoView({ block: "center" });
			const r = el.getBoundingClientRect();
			return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
		},
		label,
		scope,
	);
	if (!box) return false;
	await page.touchscreen.tap(box.x, box.y);
	return true;
};
/** Opens a tool from the bottom row and checks that its sheet is showing. */
const openTool = async (label) => {
	// A selected clip shows its own action bar: "Done" brings the tools back.
	if (await page.evaluate(() => Boolean(document.querySelector("[data-clip-actions]")))) {
		await tap("Done", "[data-clip-actions]");
		await sleep(800);
	}
	await tap(label, "nav[data-phone-tools]");
	await sleep(1500);
	const title = await page.evaluate(() => document.querySelector("[data-mobile-sheet] span")?.textContent ?? "");
	if (title !== label) {
		log(`tap on ${label} opened "${title}", clicking instead`);
		await page.evaluate((l) => [...document.querySelectorAll("nav[data-phone-tools] button")].find((b) => b.textContent.trim() === l)?.click(), label);
		await sleep(1500);
	}
};
/** Opens the export menu. A tap can get lost on a busy emulator, so it looks before it goes on. */
const openExportMenu = async () => {
	for (let attempt = 1; attempt <= 3; attempt++) {
		await tap("Export", "header");
		for (let i = 0; i < 10; i++) {
			await sleep(500);
			if (await page.evaluate(() => /Export project/.test(document.querySelector("[data-radix-popper-content-wrapper]")?.textContent ?? ""))) return;
		}
		log(`the export menu isn't open after tap ${attempt}`);
	}
	fail("the export menu doesn't open");
};
/** What the preview is doing: frames drawn, canvas size and how bright it looks on screen. */
const previewState = async () => {
	const info = await page.evaluate(() => {
		const c = document.querySelector("[data-preview-canvas] canvas");
		const r = c?.getBoundingClientRect();
		return {
			canvas: c ? `${c.width}x${c.height}` : null,
			box: r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null,
			stats: window.__previewStats ?? null,
			degraded: document.body.innerText.includes("open AOSO CUT in Chrome"),
			gpu: window.__aosoGpu ?? null,
			panic: window.__wasmPanic ?? null,
			canvases: [...document.querySelectorAll("[data-preview-canvas] canvas")].map((x) => `${x.width}x${x.height}`),
		};
	});
	if (info.box && info.box.width > 4) {
		// WebGL canvases can't be read back, so look at the screen instead.
		const png = PNG.sync.read(Buffer.from(await page.screenshot({ clip: info.box })));
		let sum = 0;
		let n = 0;
		for (let i = 0; i < png.data.length; i += 4 * 97) {
			sum += png.data[i] + png.data[i + 1] + png.data[i + 2];
			n++;
		}
		info.brightness = Math.round(sum / Math.max(1, n));
	}
	return info;
};

const waitFor = async (fn, seconds, what) => {
	for (let i = 0; i < seconds * 2; i++) {
		if (await page.evaluate(fn).catch(() => false)) return true;
		await sleep(500);
	}
	fail(`timed out waiting for ${what}`);
	return false;
};

const adb = (command) => execSync(`adb ${command}`, { maxBuffer: 64 << 20 }).toString();
const percentNow = async () => Number.parseInt((await page.evaluate(() => document.querySelector("[data-export-percent]")?.textContent ?? "100").catch(() => "0")) || "0", 10);

/** Runs `fn` in the page with the editor itself. */
const core = (fn, arg) => page.evaluate((src, arg) => { const find = () => { if (window.__core) return window.__core; const root = document.querySelector("[data-timeline-root], main, body > div"); const start = [...document.querySelectorAll("*")].find((x) => Object.keys(x).some((k) => k.startsWith("__reactFiber"))); let f = start[Object.keys(start).find((k) => k.startsWith("__reactFiber"))]; while (f.return) f = f.return; const seen = new Set(); const stack = [f]; const isCore = (v) => v && typeof v === "object" && v.timeline && v.playback && v.scenes && v.command; while (stack.length) { const n = stack.pop(); if (!n || seen.has(n)) continue; seen.add(n); let h = n.memoizedState; for (let i = 0; h && i < 60; i++, h = h.next) { const v = h.memoizedState; if (isCore(v)) return (window.__core = v); if (v && isCore(v.current)) return (window.__core = v.current); if (Array.isArray(v) && isCore(v[0])) return (window.__core = v[0]); if (h.queue && isCore(h.queue.value)) return (window.__core = h.queue.value); } for (const v of Object.values(n.memoizedProps ?? {})) if (isCore(v)) return (window.__core = v); stack.push(n.child, n.sibling); } return null; }; const c = find(); if (!c) return "no core"; return (0, eval)(`(${src})`)(c, arg); }, fn.toString(), arg);

/** A slow emulator's own launcher can hang: its "isn't responding" window then takes the keyboard from the app. */
const closeSystemDialogs = async () => {
	for (let i = 0; i < 5; i++) {
		const focus = adb("shell dumpsys window").match(/mCurrentFocus=.*/)?.[0] ?? "";
		if (!/Not Responding/i.test(focus)) return;
		log("closing", focus.trim());
		adb("shell am force-stop com.google.android.apps.nexuslauncher");
		await sleep(2000);
	}
};

/** Opens the home screen, then turns the screen off, while a video is being made: it has to go on. */
const leaveTheApp = async () => {
	const before = await percentNow();
	adb("shell input keyevent KEYCODE_HOME");
	await sleep(15000);
	const away = await percentNow();
	const front = adb("shell dumpsys activity activities").match(/topResumedActivity=.*/)?.[0] ?? "";
	const notification = adb("shell dumpsys notification --noredact").match(/android\.title=String \(([^)]*)\)[\s\S]{0,400}?android\.text=String \((\d+%)\)/);
	fs.writeFileSync(path.join(outDir, "home-while-exporting.png"), execSync("adb shell cmd statusbar expand-notifications; sleep 2; adb exec-out screencap -p", { maxBuffer: 64 << 20 }));
	adb("shell cmd statusbar collapse");
	log(`export with another app open: ${before}% -> ${away}% in 15 s;`, front.trim(), "| notification:", notification ? `${notification[1]} ${notification[2]}` : "none");
	if (/com\.aoso\.cut/.test(front)) fail("the app didn't leave the screen");
	if (away < 100 && away <= before) fail("the export stops when another app is opened");
	if (away < 100 && !notification) fail("no notification while a video is being made");
	const service = adb("shell dumpsys activity services com.aoso.cut");
	if (!/ExportService/.test(service) && away < 100) fail("the export service isn't running");
	if (away < 90) {
		adb("shell input keyevent KEYCODE_SLEEP");
		await sleep(15000);
		const dark = await percentNow();
		log(`with the screen off: ${away}% -> ${dark}% in 15 s`);
		if (dark < 100 && dark <= away) fail("the export stops when the screen turns off");
		adb("shell input keyevent KEYCODE_WAKEUP");
		adb("shell wm dismiss-keyguard");
	}
	adb("shell am start -n com.aoso.cut/.MainActivity");
	await sleep(3000);
};

/**
 * Waits for an export on the full-screen export page (or the older "Saved"
 * message), logging the percentage as it climbs, then taps Done.
 */
const waitForExport = async (what, name, { leave = false } = {}) => {
	const seen = [];
	for (let i = 0; i < 600; i++) {
		// People touch the screen while they wait. That must not end the export.
		if (i % 6 === 3 && seen.length > 0) await page.touchscreen.tap(80 + ((i * 37) % 240), 140 + ((i * 53) % 380)).catch(() => {});
		if (leave && seen.length >= 2 && process.env.DEVTOOLS_URL) {
			leave = false;
			await leaveTheApp();
		}
		const state = await page
			.evaluate(() => {
				const screen = document.querySelector("[data-export-screen]");
				return {
					phase: screen?.getAttribute("data-phase") ?? null,
					percent: document.querySelector("[data-export-percent]")?.textContent ?? null,
					text: screen?.textContent.replace(/\s+/g, " ").slice(0, 200) ?? "",
					toast: [...document.querySelectorAll("[data-sonner-toast]")].some((t) => /^Saved /.test(t.textContent.trim())),
				};
			})
			.catch(() => null);
		if (state?.percent && seen.at(-1) !== state.percent) seen.push(state.percent);
		if (state?.phase === "done" || (!state?.phase && state?.toast)) {
			log(`${what}: percentages shown`, JSON.stringify(seen));
			if (state.phase === "done") {
				log(`${what}: export page says`, JSON.stringify(state.text));
				await shot(name);
				if (seen.length < 2) fail("the export page didn't show the percentage climbing");
				await page.evaluate(() => document.querySelector("[data-export-done]")?.click());
				await sleep(800);
				if (await page.evaluate(() => Boolean(document.querySelector("[data-export-screen]")))) fail("Done didn't close the export page");
			}
			return true;
		}
		if (state?.phase === "failed") {
			await shot(`${name}-failed`);
			fail(`${what} failed: ${state.text}`);
			return false;
		}
		await sleep(500);
	}
	fail(`timed out waiting for ${what}`);
	return false;
};

// 0. What this WebView can do.
const caps = await page.evaluate(async () => ({
	userAgent: navigator.userAgent,
	videoEncoder: typeof VideoEncoder !== "undefined",
	videoDecoder: typeof VideoDecoder !== "undefined",
	audioEncoder: typeof AudioEncoder !== "undefined",
	webgpu: Boolean(navigator.gpu),
	webgl2: Boolean(document.createElement("canvas").getContext("webgl2")),
	opfs: Boolean(await navigator.storage?.getDirectory?.().then(() => true).catch(() => false)),
	plays: await Promise.all(
		["avc1.640033", "hvc1.1.6.L153.B0", "hvc1.2.4.L153.B0", "vp09.00.51.08", "av01.0.12M.08"].map(async (codec) =>
			(await globalThis.VideoDecoder?.isConfigSupported({ codec }).catch(() => null))?.supported ? codec.split(".")[0] : `no ${codec}`,
		),
	),
	h264: await VideoEncoder?.isConfigSupported?.({ codec: "avc1.42001f", width: 1280, height: 720, bitrate: 2e6, framerate: 30 }).then((r) => r.supported).catch(() => false),
	memoryGB: navigator.deviceMemory ?? null,
	screen: `${innerWidth}x${innerHeight}@${devicePixelRatio}`,
}));
log("capabilities", JSON.stringify(caps));
fs.writeFileSync(path.join(outDir, "capabilities.json"), JSON.stringify(caps, null, 2));

// 0b. Can this device show WebGL at all? A red square drawn with WebGL.
{
	const box = await page.evaluate(() => {
		const c = document.createElement("canvas");
		c.width = 64;
		c.height = 64;
		c.id = "gl-probe";
		c.style.cssText = "position:fixed;left:0;top:0;width:64px;height:64px;z-index:99999";
		document.body.appendChild(c);
		const gl = c.getContext("webgl2");
		if (!gl) return null;
		gl.clearColor(1, 0, 0, 1);
		gl.clear(gl.COLOR_BUFFER_BIT);
		return { x: 8, y: 8, width: 48, height: 48 };
	});
	await sleep(500);
	if (box) {
		const png = PNG.sync.read(Buffer.from(await page.screenshot({ clip: box })));
		log("webgl probe pixel", png.data[0], png.data[1], png.data[2]);
	} else log("webgl probe: no webgl2");
	await page.evaluate(() => document.getElementById("gl-probe")?.remove());
}

// 1. Project list, then a new project.
await waitFor(() => /\/projects\/?$/.test(location.pathname) && document.body.innerText.length > 20, 90, "the project list");
await sleep(1500);
await shot("projects");
// The app starts in Arabic; the test reads English labels. The language is in the app menu.
await tap(await page.evaluate(() => document.querySelector("[data-app-menu]")?.getAttribute("aria-label") ?? ""));
await sleep(800);
if (!(await tap("English"))) fail("no English in the app menu");
await sleep(1500);
if (!(await tap("Create your first project")) && !(await tap("New project"))) fail("no button to create a project");
await waitFor(() => location.pathname.startsWith("/editor/local"), 60, "the editor");
await waitFor(() => document.querySelector("[data-mobile-layout]") !== null, 60, "the phone layout");
await sleep(3000);
await shot("editor");

// 1b. The first-run guide: three screens, then the editor.
if (await page.evaluate(() => Boolean(document.querySelector("[data-phone-guide]")))) {
	await shot("guide");
	for (let i = 0; i < 3; i++) {
		await tap(i < 2 ? "Next" : "Start editing", "[data-phone-guide]");
		await sleep(600);
	}
	if (await page.evaluate(() => Boolean(document.querySelector("[data-phone-guide]")))) fail("the guide doesn't close");
	else log("guide shown and closed");
} else fail("no first-run guide on the phone");

// 2. A photo, made in the page, imported through the Media tool.
await page.evaluate(() => (window.__renderPerf = true));
await openTool("Media");
await page.evaluate(async () => {
	const c = document.createElement("canvas");
	c.width = 1280;
	c.height = 720;
	const ctx = c.getContext("2d");
	const g = ctx.createLinearGradient(0, 0, 1280, 720);
	g.addColorStop(0, "#ff4f8b");
	g.addColorStop(1, "#3b82f6");
	ctx.fillStyle = g;
	ctx.fillRect(0, 0, 1280, 720);
	ctx.fillStyle = "#fff";
	ctx.font = "bold 120px sans-serif";
	ctx.fillText("AOSO TEST", 260, 400);
	const blob = await new Promise((r) => c.toBlob(r, "image/png"));
	const input = [...document.querySelectorAll("input[type=file]")].pop();
	const dt = new DataTransfer();
	dt.items.add(new File([blob], "phone-test.png", { type: "image/png" }));
	input.files = dt.files;
	input.dispatchEvent(new Event("change", { bubbles: true }));
});
await waitFor(() => document.body.innerText.includes("phone-test"), 60, "the imported photo");
await sleep(1500);
if (!(await tap("Add to timeline", "[data-mobile-sheet]"))) fail("no add button for the photo");
await sleep(2500);
await shot("photo-added");
log("preview after the photo", JSON.stringify(await previewState()));
// On the emulator, also take the phone's own screen capture (it shows WebGL).
if (process.env.DEVTOOLS_URL) {
	try {
		fs.writeFileSync(path.join(outDir, "phone-screen-photo.png"), execSync("adb exec-out screencap -p", { maxBuffer: 64 << 20 }));
	} catch (e) {
		log("screencap failed", String(e));
	}
}

// 3. A text style.
await tap("Close");
await sleep(800);
await openTool("Text");
await sleep(1500);
if (!(await tap("Bold outline", "[data-mobile-sheet]"))) fail("no text style to tap");
await sleep(2500);
await shot("text-added");
await tap("Close");
await sleep(1000);

// 3b. A selected clip shows its action bar (tap a clip first if none is selected).
{
	if (!(await page.evaluate(() => Boolean(document.querySelector("[data-clip-actions]"))))) {
		const clip = await page.evaluate(() => {
			const r = document.querySelector('[data-touch="clip"]')?.getBoundingClientRect();
			return r ? { x: r.x + Math.min(30, r.width / 2), y: r.y + r.height / 2 } : null;
		});
		if (clip) await page.touchscreen.tap(clip.x, clip.y);
		await sleep(1000);
	}
	const actions = await page.evaluate(() => [...document.querySelectorAll("[data-clip-actions] button")].map((b) => b.textContent.trim()));
	log("clip actions", JSON.stringify(actions));
	if (!actions.includes("Split") || !actions.includes("Delete")) fail("no clip action bar for the selected clip");
	await shot("clip-actions");
}

// 3b2. A slider follows the finger, what it was let go at is kept, and one
//      Undo takes it back. The text's outline is there while it is switched on.
{
	const size = () =>
		page.evaluate(() => {
			const cap = [...document.querySelectorAll("[data-mobile-sheet] [role=slider]")].find((x) => x.getAttribute("aria-label") === "Font size");
			if (!cap) return null;
			cap.scrollIntoView({ block: "center" });
			const r = cap.getBoundingClientRect();
			const bar = cap.closest("[data-orientation]:not([role=slider])").getBoundingClientRect();
			return { x: r.x + r.width / 2, y: r.y + r.height / 2, left: bar.x, right: bar.right, says: cap.getAttribute("aria-valuetext") };
		});
	await tap("Text", "[data-clip-actions]");
	await sleep(1500);
	await size();
	await sleep(400);
	const start = await size();
	if (!start) fail("no font size slider for the text");
	else {
		const goal = start.left + (start.right - start.left) * 0.7;
		await page.touchscreen.touchStart(start.x, start.y);
		for (let i = 1; i <= 8; i++) {
			await page.touchscreen.touchMove(start.x + ((goal - start.x) * i) / 8, start.y);
			await sleep(60);
		}
		const during = await size();
		await page.touchscreen.touchEnd();
		await sleep(800);
		const after = await size();
		log("font size slider", start.says, "->", during?.says, "->", after?.says);
		if (!during || Math.abs(during.x - goal) > 16) fail("the slider doesn't follow the finger");
		if (!after || after.says === start.says || Math.abs(after.x - goal) > 16) fail("what the slider was let go at isn't kept");
		await shot("text-settings");
		await tap("Undo");
		await sleep(1000);
		const undone = await size();
		if (undone?.says !== start.says) fail(`one Undo doesn't take the slider back (${undone?.says})`);
	}
	// Writing with the phone's own keyboard: it opens, the words stay in sight
	// above it, and what it writes gets to the text on the timeline.
	const box = () =>
		page.evaluate(() => {
			const area = document.querySelector("[data-mobile-sheet] textarea");
			if (!area) return null;
			const r = area.getBoundingClientRect();
			return { x: r.x + r.width / 2, y: r.y + r.height / 2, top: r.top, bottom: r.bottom, height: innerHeight, value: area.value, focused: document.activeElement === area };
		});
	await page.evaluate(() => document.querySelector("[data-mobile-sheet] textarea")?.scrollIntoView({ block: "center" }));
	await sleep(500);
	const resting = await box();
	if (!resting) fail("no box to write the text in");
	else {
		if (process.env.DEVTOOLS_URL) await closeSystemDialogs();
		await page.touchscreen.tap(resting.x, resting.y);
		await sleep(3000);
		const writing = await box();
		log("writing", JSON.stringify({ resting, writing }));
		if (!writing?.focused) fail("a tap doesn't put the cursor in the text");
		if (writing && (writing.top < 0 || writing.bottom > writing.height)) fail("the keyboard covers the text being written");
		if (process.env.DEVTOOLS_URL) {
			fs.writeFileSync(path.join(outDir, "keyboard.png"), execSync("adb exec-out screencap -p", { maxBuffer: 64 << 20 }));
			if (!/mInputShown=true/.test(adb("shell dumpsys input_method"))) fail("the keyboard doesn't open");
			// The middle of the keyboard's second row of letters, on a Pixel 7.
			const [width, height] = (adb("shell wm size").match(/(\d+)x(\d+)/) ?? []).slice(1).map(Number);
			for (let i = 0; i < 3; i++) {
				adb(`shell input tap ${Math.round(width * 0.5)} ${Math.round(height * 0.815)}`);
				await sleep(700);
			}
			const written = await box();
			const clip = await page.evaluate(() => [...document.querySelectorAll('[data-touch="clip"]')].map((c) => c.textContent.trim()));
			log("written with the phone's keyboard", JSON.stringify(written?.value), JSON.stringify(clip));
			if (written?.value === resting.value) fail("the phone's keyboard doesn't write");
			else if (!clip.includes(written.value)) fail("what the keyboard wrote isn't in the clip");
			for (let i = 0; i < 3; i++) adb("shell input keyevent KEYCODE_DEL");
			await sleep(500);
			adb("shell input keyevent KEYCODE_BACK");
			await sleep(1500);
			if (!(await page.evaluate(() => Boolean(document.querySelector("[data-mobile-sheet]"))))) fail("closing the keyboard closed the panel");
		} else await page.evaluate(() => document.activeElement?.blur());
	}
	const outline = () => page.evaluate(() => Boolean(document.querySelector('[data-part="stroke.width"] [role=slider]')));
	const had = await outline();
	await page.evaluate(() => document.querySelector('[data-part="stroke.width"] [role=switch]')?.click());
	await sleep(800);
	if ((await outline()) === had) fail("the outline can't be switched");
	await tap("Close");
	await sleep(1000);
}

// 3c. Templates start with the beat video.
await openTool("Templates");
await sleep(1200);
if (!(await page.evaluate(() => Boolean(document.querySelector("[data-mobile-sheet] [data-beat-video]"))))) fail("no beat video card in Templates");
await tap("Close");
await sleep(800);
if (await page.evaluate(() => Boolean(document.querySelector("[data-clip-actions]")))) {
	await tap("Done", "[data-clip-actions]");
	await sleep(800);
}

// 4. Play for a moment (the preview must keep up), then export.
await tap("Play");
await sleep(3000);
await tap("Pause");
await shot("after-play");
const preview = await previewState();
log("preview after play", JSON.stringify(preview));
// The emulator's page screenshots leave out WebGL (see the probe above), so a
// dark preview there is only reported; the exported video is checked instead.
if (typeof preview.brightness === "number" && preview.brightness < 30) {
	if (process.env.DEVTOOLS_URL) log("preview looks dark in the page screenshot (WebGL is not captured here)");
	else fail("the preview stays black");
}
// 4a. Full screen shows the video alone, turned on its side when it is wide;
//     the phone's Back button closes it.
{
	const state = () =>
		page.evaluate(() => ({ width: innerWidth, height: innerHeight, watching: Boolean(document.querySelector("[data-watching]")) }));
	const until = async (done) => {
		let now = await state();
		for (let i = 0; i < 20 && !done(now); i++) {
			await sleep(500);
			now = await state();
		}
		return now;
	};
	const before = await state();
	const isWide = await page.evaluate(() => {
		const r = document.querySelector("[data-preview-canvas]").getBoundingClientRect();
		return r.width > r.height;
	});
	// Only the app itself can turn the screen; the stand-in has no screen to turn.
	const turns = Boolean(process.env.DEVTOOLS_URL) && isWide;
	await tap("Full screen");
	const during = await until((now) => now.watching && (!turns || now.width > now.height));
	log("full screen", JSON.stringify(before), "->", JSON.stringify(during), isWide ? "wide video" : "tall video");
	if (!during.watching) fail("full screen didn't open");
	if (turns && during.width < during.height) fail("a wide video didn't turn the screen");
	await sleep(1000);
	await shot("full-screen");
	const back = await page.evaluate(() => window.__aosoBack?.() ?? "");
	const after = await until((now) => !now.watching && Math.abs(now.width - before.width) < 5);
	log("after Back", JSON.stringify(back), JSON.stringify(after));
	if (after.watching) fail("Back didn't close full screen");
	if (Math.abs(after.width - before.width) >= 5) fail("the screen didn't turn back");
}

await openExportMenu();
await sleep(1000);
await shot("export-menu");
{
	const sizeLine = await page.evaluate(() => document.querySelector("[data-quick-size] p")?.textContent ?? "");
	log("export size line", sizeLine);
	if (!/MB/.test(sizeLine)) fail("no file size estimate in Export");
}
await tap("Export", "[data-radix-popper-content-wrapper]");
const saved = await waitForExport("the export", "exported");
const toasts = await page.evaluate(() => [...document.querySelectorAll("[data-sonner-toast]")].map((t) => t.textContent.trim()));
log("toasts", JSON.stringify(toasts));
if (saved) log("export saved");
const local = await page.evaluate(() => window.__phone?.saved() ?? null).catch(() => null);
if (local) {
	log("files written to the stand-in phone", JSON.stringify(local));
	if (!local.some((file) => file.bytes > 1000)) fail("the export was empty");
}

// 5. Reopen from the project list (projects must survive).
await page.goto(new URL("/projects/", page.url()).href, { waitUntil: "networkidle2" }).catch(() => {});
await sleep(3000);
const projectCount = await page.evaluate(() => document.querySelectorAll("a[href*='/editor/local']").length);
log("projects listed", projectCount);
if (projectCount < 1) fail("the project is not in the list");
await shot("projects-after");

// 6. Auto captions: open the project again, add a short spoken clip and let
//    the speech model (downloaded on first use) caption it on the device.
if (process.env.SKIP_CAPTIONS !== "1") {
	await page.evaluate(() => document.querySelector("a[href*='/editor/local']")?.click());
	await waitFor(() => document.querySelector("[data-mobile-layout]") !== null, 90, "the editor again");
	await sleep(3000);
	await openTool("Media");
	const speech = fs.readFileSync(new URL("./speech-en.mp4", import.meta.url)).toString("base64");
	await page.evaluate(async (b64) => {
		const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
		const input = [...document.querySelectorAll("input[type=file]")].pop();
		const dt = new DataTransfer();
		dt.items.add(new File([bytes], "speech-en.mp4", { type: "video/mp4" }));
		input.files = dt.files;
		input.dispatchEvent(new Event("change", { bubbles: true }));
	}, speech);
	await waitFor(() => document.body.innerText.includes("speech-en"), 60, "the spoken clip");
	await sleep(1500);
	const added = await page.evaluate(() => {
		// The "Add to timeline" button on the spoken clip's card.
		let node = [...document.querySelectorAll("[data-mobile-sheet] *")].find((el) => el.children.length === 0 && el.textContent?.includes("speech-en"));
		while (node && !node.querySelector?.('button[aria-label="Add to timeline"]')) node = node.parentElement;
		const add = node?.querySelector('button[aria-label="Add to timeline"]');
		add?.click();
		return Boolean(add);
	});
	if (!added) fail("no add button for the spoken clip");
	await sleep(2500);
	await tap("Close");
	await sleep(800);
	await openTool("Captions");
	await sleep(1500);
	await tap("English", "[data-auto-captions]");
	await tap("Fast, 76 MB", "[data-auto-captions]");
	await shot("captions-panel");
	const started = Date.now();
	await tap("Generate captions", "[data-auto-captions]");
	let lastStatus = "";
	let result = "";
	while (Date.now() - started < 10 * 60_000) {
		const status = await page.evaluate(() => document.querySelector("[data-auto-captions-progress] span")?.textContent ?? "").catch(() => "");
		if (status && status !== lastStatus) log(`captions ${Math.round((Date.now() - started) / 1000)}s: ${status}`);
		lastStatus = status;
		result = (await page.evaluate(() => [...document.querySelectorAll("[data-sonner-toast]")].map((t) => t.textContent.trim()).find((t) => /captions added|Couldn't make captions|No speech was found/.test(t)) ?? "").catch(() => "")) || "";
		if (result) break;
		await sleep(2000);
	}
	log("captions result", result || "(no answer in 10 minutes)", `${Math.round((Date.now() - started) / 1000)}s`);
	await tap("Close");
	await sleep(1000);
	const captionTexts = await page.evaluate(() => [...document.querySelectorAll('[data-touch="clip"]')].map((c) => c.textContent.trim()).filter((t) => t && !/\.(png|mp4)$/.test(t) && t !== "BIG TITLE"));
	log("caption clips", JSON.stringify(captionTexts));
	await shot("captions-added");
	if (!/captions added/.test(result)) fail("auto captions didn't finish");
	else if (!captionTexts.join(" ").toLowerCase().includes("video")) fail("the captions don't contain the spoken words");

	// 6b. Text to speech: the voice model (downloaded on first use) speaks a
	//     sentence on the device and it lands on the timeline with captions.
	if (process.env.SKIP_TTS !== "1") {
		if (await page.evaluate(() => Boolean(document.querySelector("[data-clip-actions]")))) {
			await tap("Done", "[data-clip-actions]");
			await sleep(600);
		}
		await openTool("Sounds");
		await tap("Speak text");
		await sleep(1200);
		if (!(await tap("I agree", "[data-tts]"))) fail("no licence agreement before the first voice");
		await sleep(600);
		await page.focus("[data-tts-text]");
		await page.keyboard.type("Welcome to AOSO CUT. Make a beautiful video on your phone.");
		await page.evaluate(() => [...document.querySelectorAll("[data-tts] label")].find((l) => /captions/.test(l.textContent))?.querySelector("input")?.click());
		await shot("tts-panel");
		const spokeAt = Date.now();
		await tap("Add to timeline", "[data-tts]");
		let ttsStatus = "";
		let ttsResult = "";
		while (Date.now() - spokeAt < 10 * 60_000) {
			const status = await page.evaluate(() => document.querySelector("[data-tts-progress] span")?.textContent ?? "").catch(() => "");
			if (status && status !== ttsStatus) log(`voice ${Math.round((Date.now() - spokeAt) / 1000)}s: ${status}`);
			ttsStatus = status;
			ttsResult = (await page.evaluate(() => [...document.querySelectorAll("[data-sonner-toast]")].map((t) => t.textContent.trim()).find((t) => /^Voice - .* added|Couldn't make the voice|Couldn't add the voice/.test(t)) ?? "").catch(() => "")) || "";
			if (ttsResult) break;
			await sleep(2000);
		}
		log("voice result", ttsResult || "(no answer in 10 minutes)", `${Math.round((Date.now() - spokeAt) / 1000)}s`);
		await tap("Close");
		await sleep(1000);
		const ttsClips = await page.evaluate(() => [...document.querySelectorAll('[data-touch="clip"]')].map((c) => c.textContent.trim()));
		log("clips after the voice", JSON.stringify(ttsClips));
		await shot("tts-added");
		if (!/added/.test(ttsResult)) fail("text to speech didn't finish");
		else if (!ttsClips.some((t) => t.startsWith("Voice - Welcome")) || !ttsClips.includes("Make a beautiful video on your phone.")) fail("the voice or its captions aren't on the timeline");
	}

	// 7. Export again, now with sound, so the audio codec can be checked
	//    (MP4 should carry AAC: Opus in MP4 doesn't play everywhere).
	if (await page.evaluate(() => Boolean(document.querySelector("[data-clip-actions]")))) {
		await tap("Done", "[data-clip-actions]");
		await sleep(600);
	}
	await page.evaluate(() => document.querySelectorAll("[data-sonner-toast] button").forEach((b) => b.click()));
	await sleep(1000);
	await openExportMenu();
	await sleep(1000);
	await tap("Export", "[data-radix-popper-content-wrapper]");
	const savedAgain = await waitForExport("the export with sound", "exported-with-sound", { leave: true });
	log("export with sound", savedAgain ? "saved" : "not saved");
	if (!savedAgain) {
		await shot("export-with-sound");
		log("screen", (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, " ").slice(0, 600));
	}
}

// 8. Many effects on one clip, with the graphics chip taken away half way, as phones
//    do when it is busy: the video still gets every picture.
{
	const mixed = await core(async (c) => {
		const tracks = c.scenes.getActiveScene().tracks;
		const photo = tracks.main.elements.find((e) => e.type === "image");
		if (!photo) return { error: "no photo on the timeline" };
		const second = 120000;
		const fx = (type) => ({ id: type, type, enabled: true, amount: 0.7 });
		const rectangle = { feather: 40, inverted: false, strokeColor: "#ffffff", strokeWidth: 0, strokeAlign: "center", centerX: 0, centerY: 0, width: 0.8, height: 0.8, rotation: 0, scale: 1 };
		const clip = {
			...photo,
			startTime: 0,
			duration: second,
			params: { ...photo.params, "transform.turnY": 25, motionBlur: 1 },
			videoFx: ["glow", "zoom-blur", "tilt-shift", "vhs", "film-grain", "rgb-split"].map(fx),
			motion: { in: { type: "in-zoom-in", duration: 0.4 } },
			masks: [{ id: "mask", type: "rectangle", params: rectangle }],
		};
		const blur = { type: "effect", effectType: "blur", id: "blur", name: "Blur", startTime: 0, duration: second, trimStart: 0, trimEnd: 0, params: { intensity: 40 } };
		c.timeline.updateTracks({ overlay: [{ id: "blurs", type: "effect", name: "Effect", hidden: false, elements: [blur] }], main: { ...tracks.main, elements: [clip] }, audio: [] });
		await new Promise((resolve) => setTimeout(resolve, 2000));
		const started = performance.now();
		let taken = 0;
		const result = await c.renderer.exportProject({
			options: { format: "mp4", quality: "medium", resolution: 480, includeAudio: false },
			onProgress: ({ progress }) => {
				if (taken > 0 || progress < 0.4) return;
				taken++;
				document.querySelector("[data-mobile-layout] canvas")?.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
			},
		});
		return { success: result.success, error: result.error, bytes: result.buffer?.byteLength, taken, seconds: Math.round((performance.now() - started) / 1000) };
	}).catch((error) => ({ error: String(error).slice(0, 300) }));
	log("many effects, graphics chip taken away", JSON.stringify(mixed));
	if (!mixed.success || !(mixed.bytes > 5000)) fail("a video with many effects isn't finished");
	await sleep(2500);
	log("preview after that", JSON.stringify(await previewState()));
	await shot("many-effects");
}

// 9. The phone's Back button: it closes an open panel first, then leaves the
//    editor for the project list, and doesn't close the app.
{
	const back = async () => {
		if (process.env.DEVTOOLS_URL) {
			// A system dialog left open (see run-on-emulator.sh) would take the key.
			try {
				execSync("adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS", { stdio: "ignore" });
			} catch {
				// Not allowed on every Android version.
			}
			execSync("adb shell input keyevent 4");
		}
		else await page.evaluate(() => window.__aosoBack?.());
		await sleep(1500);
	};
	try {
		if (await page.evaluate(() => Boolean(document.querySelector("[data-clip-actions]")))) {
			await tap("Done", "[data-clip-actions]");
			await sleep(600);
		}
		await openTool("Sounds");
		await sleep(800);
		const opened = await page.evaluate(() => Boolean(document.querySelector("[data-mobile-sheet]")));
		log(
			"open before Back",
			JSON.stringify(
				await page.evaluate(() =>
					[
						...document.querySelectorAll(
							'[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="menu"][data-state="open"], [data-radix-popper-content-wrapper] [data-state="open"]',
						),
					].map((e) => `${e.tagName}.${e.getAttribute("role") ?? ""} ${e.textContent.trim().slice(0, 60)}`),
				),
			),
		);
		await back();
		const after = await page.evaluate(() => ({ sheet: Boolean(document.querySelector("[data-mobile-sheet]")), path: location.pathname }));
		log("back with a panel open", JSON.stringify({ opened, ...after }));
		if (!opened || after.sheet || !after.path.includes("/editor")) fail("Back didn't just close the open panel");
		await back();
		const page2 = await page.evaluate(() => location.pathname);
		log("back in the editor", page2);
		if (!page2.includes("/projects")) fail("Back in the editor didn't go to the project list");
		await shot("after-back");
	} catch (error) {
		fail(`Back button: ${error instanceof Error ? error.message : error} (did the app close?)`);
	}
}

const pickerCalls = await page.evaluate(() => window.__pickerCalls ?? 0).catch(() => 0);
log("save dialogs asked for", pickerCalls);
if (pickerCalls > 0) fail("the Android app asked for the browser's save dialog (it can't open on newer WebViews)");

const serious = errors.filter((e) => !/favicon|ResizeObserver|Failed to load resource/.test(e));
log("errors", serious.length, JSON.stringify(serious.slice(0, 10)));
if (serious.length) fail("errors in the page");
fs.writeFileSync(path.join(outDir, "errors.json"), JSON.stringify(errors, null, 2));
fs.writeFileSync(path.join(outDir, "console.txt"), consoleLog.join("\n"));
if (process.env.DEVTOOLS_URL) await browser.disconnect();
else await browser.close();
log(process.exitCode ? "FAILED" : "PASSED");
