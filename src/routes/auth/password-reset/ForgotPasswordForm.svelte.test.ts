// @vitest-environment jsdom

import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PSEUDO_MESSAGE } from "#lib/i18n/fixtures/pseudo-message.ts";
import { setLocale, SOURCE_LOCALE } from "#lib/i18n/index.ts";
import ForgotPasswordForm from "./ForgotPasswordForm.svelte";

const { openExternalLink } = vi.hoisted(() => ({ openExternalLink: vi.fn() }));

vi.mock("#lib/platform/link-opener.ts", () => ({ openExternalLink }));

afterEach(async () => {
	cleanup();
	openExternalLink.mockReset();
	await setLocale({ locale: SOURCE_LOCALE });
});

describe("ForgotPasswordForm", () => {
	it("opens Grindr's password reset page", async () => {
		const { getByRole } = render(ForgotPasswordForm);

		await fireEvent.click(
			getByRole("button", { name: "Open Grindr password reset" }),
		);

		expect(openExternalLink).toHaveBeenCalledExactlyOnceWith(
			"https://web.grindr.com/forgot-password",
		);
	});

	it("names the sign-in page in the active locale", async () => {
		const { container } = render(ForgotPasswordForm);
		await setLocale({ locale: "en-XA" });

		const signIn = container.querySelector('a[href="/auth/sign-in"]');
		expect(signIn?.textContent.trim()).toMatch(PSEUDO_MESSAGE);
	});
});
