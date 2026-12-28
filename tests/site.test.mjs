// Checks for the home page and the blog (WEB-011). Run: node tests/site.test.mjs
// Needs Playwright with Chromium (npm i -D playwright && npx playwright install chromium).
// Serves the repo on a local port; the apps' own icons (other repos) are answered with a blank image.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pw = await import(process.env.PLAYWRIGHT || "playwright");
const chromium = pw.chromium || pw.default.chromium;

const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok, detail }); };
const html = await readFile(path.join(ROOT, "index.html"), "utf8");
const head = html.slice(0, html.indexOf("</head>"));
const readme = await readFile(path.join(ROOT, "README.md"), "utf8");
const APPS = ["Mado", "Tansu", "Mimamori", "Wavestr", "Usus"];
const OTHERS = ["Gift Roulette", "Kairo"];

// 2) sharing tags
const meta = (attr, name) => (head.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`)) || [])[1];
const desc = meta("name", "description") || "";
check("description names the five apps", APPS.every(a => desc.includes(a)), desc);
for (const [a, n] of [["property", "og:title"], ["property", "og:description"], ["property", "og:image"], ["property", "og:url"], ["name", "twitter:card"], ["name", "twitter:image"]])
	check(`${n} present`, !!meta(a, n));
const ogImg = meta("property", "og:image") || "";
check("og:image is stored in the repo", ogImg.startsWith("https://oluengo.github.io/") && existsSync(path.join(ROOT, ogImg.replace("https://oluengo.github.io/", ""))), ogImg);
// 3) README
check("README lists every public app and project", [...APPS, ...OTHERS].every(a => readme.includes(`[${a}]`)), [...APPS, ...OTHERS].filter(a => !readme.includes(`[${a}]`)).join(", "));
// 5) theme before first paint
check("theme is applied in <head>", /<script>[^<]*localStorage\.getItem\("theme"\)[^<]*<\/script>/.test(head));
// 6) noscript
const ns = (html.match(/<noscript>([\s\S]*?)<\/noscript>/) || [])[1] || "";
check("<noscript> lists the apps", [...APPS, ...OTHERS].every(a => ns.includes(a)));
// 7) repeated CSS and icons
const css = (html.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || "";
const top = css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "").replace(/@font-face\s*\{[^}]*\}/g, "").replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
const sels = [...top.matchAll(/([^{}]+)\{[^}]*\}/g)].map(m => m[1].trim()).filter(Boolean);
const dup = [...new Set(sels.filter((s, i) => sels.indexOf(s) !== i))];
check("no CSS selector is written twice", dup.length === 0, dup.join(" | "));
check("the Nostr logo is in the page only once", (html.match(/M5\.53 20\.71/g) || []).length <= 1, String((html.match(/M5\.53 20\.71/g) || []).length));
// 9) icon and photo in the repo
const ext = [...html.matchAll(/(?:src|href)="(https?:\/\/[^"]+\.(?:png|jpe?g|webp|svg|ico)[^"]*|https:\/\/avatars\.githubusercontent\.com[^"]*)"/g)].map(m => m[1]);
check("icon and photo are stored in the repo", ext.length === 0, ext.join(" "));
// 8) blog
for (const f of ["blog/index.html", "blog/admin/index.html", "blog/app/index.html"]) {
	const b = await readFile(path.join(ROOT, f), "utf8");
	check(`${f}: CSP`, /http-equiv="Content-Security-Policy"/.test(b));
	check(`${f}: no inline scripts`, !/<script(?![^>]*\bsrc=)[^>]*>/.test(b));
	check(`${f}: no code from other servers`, !/<script[^>]+src="https?:/.test(b));
}
const blog = await readFile(path.join(ROOT, "blog/index.html"), "utf8");
check("blog uses Mado's own marked and DOMPurify", blog.includes('src="/mado/assets/js/vendor/marked.min.js"') && blog.includes('src="/mado/assets/js/vendor/purify.min.js"'));

// browser checks
const TYPES = { ".html": "text/html", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".js": "text/javascript" };
const srv = createServer(async (req, res) => {
	const u = decodeURIComponent(new URL(req.url, "http://x").pathname);
	let f = path.join(ROOT, u.endsWith("/") ? u + "index.html" : u);
	try { const b = await readFile(f); res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); res.end(b); }
	catch { res.writeHead(/\.(png|svg)$/.test(u) ? 200 : 404, { "content-type": "image/svg+xml" }); res.end('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'); }
}).listen(0, "127.0.0.1");
await new Promise(r => srv.once("listening", r));
const URL0 = `http://127.0.0.1:${srv.address().port}/`;
const browser = await chromium.launch();
try {
	for (const scheme of ["dark", "light"]) {
		const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: scheme });
		await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
		const page = await ctx.newPage();
		await page.goto(URL0); await page.waitForTimeout(300);
		// 1) contrast of the coloured bits on each card: their own colour against the pixels behind them
		const items = await page.evaluate(() => [...document.querySelectorAll(".app .go, .app .links2 a, .app .pill:not(.nostr)")].map(el => {
			el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); const c = getComputedStyle(el);
			return { app: el.closest(".app").className.replace("app app-", ""), what: el.className || el.textContent.trim(), color: c.color, x: r.left + 2, y: r.top + 2, w: r.width, h: r.height, top: window.scrollY };
		}));
		const shot = await page.screenshot({ fullPage: true });
		const px = await page.evaluate(async ({ b64, pts }) => {
			const img = new Image(); img.src = "data:image/png;base64," + b64; await img.decode();
			const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const g = c.getContext("2d"); g.drawImage(img, 0, 0);
			return pts.map(p => [...g.getImageData(Math.round(p.x), Math.round(p.y + p.top), 1, 1).data].slice(0, 3));
		}, { b64: shot.toString("base64"), pts: items });
		const lum = ([r, g, b]) => [r, g, b].map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
		const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
		const bad = items.map((it, i) => ({ ...it, r: ratio(it.color.match(/\d+/g).slice(0, 3).map(Number), px[i]) })).filter(it => it.r < 4.5);
		check(`contrast 4.5 or more on the cards (${scheme})`, bad.length === 0, bad.map(b => `${b.app} ${b.what} ${b.r.toFixed(2)}`).join("; "));
		if (scheme === "dark") {
			// 4) zap and Bitcoin: copy and also open the wallet
			await page.evaluate(() => { window.__opened = []; window.addEventListener("click", e => { const a = e.target.closest("a"); if (a) window.__opened.push([a.getAttribute("href"), e.defaultPrevented]); }); });
			await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
			for (const lbl of ["Zap", "BTC"]) await page.locator(`footer a[aria-label="${lbl}"]`).click().catch(() => {});
			const opened = await page.evaluate(() => window.__opened);
			check("zap opens lightning: and Bitcoin opens bitcoin:", opened.length === 2 && opened.every(([h, prevented]) => /^(lightning|bitcoin):/.test(h) && !prevented), JSON.stringify(opened));
		}
		await ctx.close();
	}
} finally { await browser.close(); srv.close(); }

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.name}${r.ok || !r.detail ? "" : " — " + r.detail}`);
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
