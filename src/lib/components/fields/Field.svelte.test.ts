// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";

import { Input } from "#lib/components/ui/input/index.ts";
import { describedByIds } from "./field-a11y.svelte.ts";
import FieldA11yProbe from "./FieldA11yProbe.svelte";

afterEach(cleanup);

function describedElement(input: HTMLElement): HTMLElement | null {
	const id = input.getAttribute("aria-describedby");
	return id === null ? null : document.getElementById(id);
}

describe("field errors", () => {
	it("points the control at the error and marks it invalid", () => {
		render(FieldA11yProbe, {
			props: { label: "Email", error: "Enter an email address" },
		});

		const input = screen.getByRole("textbox", { name: "Email" });
		expect(input.getAttribute("aria-invalid")).toBe("true");
		expect(describedElement(input)?.textContent).toBe(
			"Enter an email address",
		);
		expect(describedElement(input)?.getAttribute("role")).toBe("alert");
	});

	it("describes a hint without marking the control invalid", () => {
		render(FieldA11yProbe, {
			props: { label: "Email", hint: "Use the address you sign in with" },
		});

		const input = screen.getByRole("textbox", { name: "Email" });
		expect(input.hasAttribute("aria-invalid")).toBe(false);
		expect(describedElement(input)?.textContent).toBe(
			"Use the address you sign in with",
		);
		expect(describedElement(input)?.getAttribute("role")).toBeNull();
	});

	it("keeps an explicit aria-invalid from the control", () => {
		render(FieldA11yProbe, {
			props: {
				label: "Email",
				error: "Enter an email address",
				explicitInvalid: false,
			},
		});

		expect(
			screen
				.getByRole("textbox", { name: "Email" })
				.getAttribute("aria-invalid"),
		).toBe("false");
	});

	it("leaves an input outside a field undescribed", () => {
		render(Input, { props: { "aria-label": "Search" } });

		const input = screen.getByRole("textbox", { name: "Search" });
		expect(input.hasAttribute("aria-invalid")).toBe(false);
		expect(input.hasAttribute("aria-describedby")).toBe(false);
		expect(input.classList.contains("md:can-hover:text-sm")).toBe(true);
		expect(input.classList.contains("md:text-sm")).toBe(false);
		expect(input.classList.contains("not-can-hover:min-h-11")).toBe(true);
	});
});

describe("describedByIds", () => {
	it("joins a control description with the field description", () => {
		expect(describedByIds("hint", "error")).toBe("hint error");
		expect(describedByIds("same", "same")).toBe("same");
		expect(describedByIds(undefined, "error")).toBe("error");
		expect(describedByIds("hint", undefined)).toBe("hint");
	});
});
