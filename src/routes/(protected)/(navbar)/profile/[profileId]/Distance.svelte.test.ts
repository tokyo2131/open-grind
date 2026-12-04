// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";

import Distance from "./Distance.svelte";

afterEach(cleanup);

describe("Profile distance button", () => {
	it("opens and closes the reported-distance explanation", async () => {
		render(Distance, { props: { distance: 1234, interactive: true } });
		const button = screen.getByRole("button", { name: /Distance/ });
		const panel = document.getElementById(
			button.getAttribute("aria-controls") ?? "",
		);
		expect(button.textContent).toContain("1.2 km");
		expect(button.getAttribute("aria-expanded")).toBe("false");
		expect(panel?.hidden).toBe(true);

		await fireEvent.click(button);
		expect(button.getAttribute("aria-expanded")).toBe("true");
		expect(panel?.hidden).toBe(false);
		expect(panel?.textContent).toContain("Reported distance only.");

		await fireEvent.click(button);
		expect(panel?.hidden).toBe(true);
	});

	it("does not expose a distance when it is unavailable", () => {
		render(Distance, { props: { distance: null, interactive: true } });
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("keeps the loading preview read-only", () => {
		render(Distance, { props: { distance: 245 } });
		expect(screen.getByText("245 m")).toBeDefined();
		expect(screen.queryByRole("button")).toBeNull();
	});
});
