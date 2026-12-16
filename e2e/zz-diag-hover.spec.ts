import { test } from "@playwright/test";
import { FIRST_ROUTE_COMPILE_MS, installTauriShim } from "./support/app";

test("diag: pointer events around a tap then a mouse move", async ({ page, browserName }) => {
	await installTauriShim(page, { platform: "macos" });
	await page.addInitScript(() => {
		const w = window as unknown as { __ev: string[] };
		w.__ev = [];
		for (const type of ["pointermove", "pointerdown", "pointerup", "mousemove"]) {
			window.addEventListener(type, (e) => {
				const p = e as PointerEvent;
				w.__ev.push(`${type} pt=${p.pointerType ?? "-"} b=${p.buttons} trusted=${p.isTrusted} mv=${p.movementX},${p.movementY} attr=${document.documentElement.hasAttribute("data-hover-pointer")}`);
			}, true);
		}
	});
	await page.goto("/");
	const browse = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Browse" });
	await browse.waitFor({ timeout: FIRST_ROUTE_COMPILE_MS });
	const mark = (label: string) => browse.evaluate((el, l) => (window as unknown as { __ev: string[] }).__ev.push(`--- ${l} attr=${document.documentElement.hasAttribute("data-hover-pointer")} hover=${el.matches(":hover")} active=${el.matches(":active")} bg=${getComputedStyle(el).backgroundColor} hovered=[${[...document.querySelectorAll(":hover")].map((e) => e.tagName + (e.getAttribute("data-dock-tab") ? "#" + e.getAttribute("data-dock-tab") : "")).join(" ")}] anims=${el.getAnimations().length}`), label);
	console.log("BROWSER", browserName, page.context().browser()?.version());
	await mark("hover");
	await browse.hover();
	await page.waitForTimeout(300);
	await mark("tap");
	await browse.tap();
	await page.waitForTimeout(300);
	await mark("mouse.move");
	const box = (await browse.boundingBox())!;
	await page.mouse.move(box.x + box.width / 2 + 4, box.y + box.height / 2);
	await page.waitForTimeout(300);
	await mark("end");
	await page.waitForTimeout(1500);
	await mark("end+1.5s");
	const rules = await browse.evaluate((el) => { const out: string[] = []; const walk = (r: CSSRule) => { const g = r as CSSGroupingRule; if (g.cssRules) for (const c of g.cssRules) walk(c); const st = r as CSSStyleRule; if (st.selectorText && /background/.test(st.cssText) && /dock/.test(st.selectorText)) { let m = false; try { m = el.matches(st.selectorText); } catch {} out.push(`${m ? "MATCH" : "no   "} ${st.selectorText} { ${st.style.background || st.style.backgroundColor} }`); } }; for (const sh of document.styleSheets) { try { for (const r of sh.cssRules) walk(r); } catch {} } return out; });
	console.log("RULES\n" + rules.join("\n"));
	console.log("EVENTS\n" + (await page.evaluate(() => (window as unknown as { __ev: string[] }).__ev)).join("\n"));
});
