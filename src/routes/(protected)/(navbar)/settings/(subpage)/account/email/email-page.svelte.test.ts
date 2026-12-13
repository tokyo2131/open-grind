// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { updateEmail, showErrorToast, success } = vi.hoisted(() => ({
	updateEmail: vi.fn<() => Promise<void>>(),
	showErrorToast: vi.fn(),
	success: vi.fn(),
}));

vi.mock("#lib/api/settings/account.ts", () => ({ updateEmail }));
vi.mock("#lib/api/error-toast.ts", () => ({ showErrorToast }));
vi.mock("svelte-sonner", () => ({ toast: { success } }));

import EmailPage from "./+page.svelte";

const save = () => screen.getByRole("button", { name: "Save changes" });

async function typeInto(name: string, value: string) {
	await fireEvent.input(screen.getByRole("textbox", { name }), {
		target: { value },
	});
}

beforeEach(() => {
	vi.clearAllMocks();
	updateEmail.mockResolvedValue(undefined);
	render(EmailPage);
});

afterEach(cleanup);

describe("the email setting", () => {
	it("waits for an email address and the current password", async () => {
		expect(
			screen.queryByRole("button", { name: "Save changes" }),
		).toBeNull();

		await typeInto("New email", "not-an-email");

		expect(screen.getByText("Enter an email address")).toBeTruthy();
		expect(save().hasAttribute("disabled")).toBe(true);

		await typeInto("New email", "next@example.com");
		await fireEvent.input(screen.getByLabelText("Password"), {
			target: { value: "current" },
		});

		expect(save().hasAttribute("disabled")).toBe(false);
	});

	it("sends the trimmed email with the password and clears the form", async () => {
		await typeInto("New email", "  next@example.com  ");
		await fireEvent.input(screen.getByLabelText("Password"), {
			target: { value: "current" },
		});

		await fireEvent.click(save());

		await vi.waitFor(() =>
			expect(updateEmail).toHaveBeenCalledExactlyOnceWith({
				email: "next@example.com",
				password: "current",
			}),
		);
		expect(success).toHaveBeenCalledWith("Email updated");
		expect(
			screen.getByRole("textbox", { name: "New email" }),
		).toHaveProperty("value", "");
	});

	it("keeps what was typed when the update fails", async () => {
		updateEmail.mockRejectedValueOnce(new Error("taken"));
		await typeInto("New email", "next@example.com");
		await fireEvent.input(screen.getByLabelText("Password"), {
			target: { value: "current" },
		});

		await fireEvent.click(save());

		await vi.waitFor(() =>
			expect(showErrorToast).toHaveBeenCalledWith(
				expect.objectContaining({ label: "Couldn’t update email" }),
			),
		);
		expect(
			screen.getByRole("textbox", { name: "New email" }),
		).toHaveProperty("value", "next@example.com");
	});
});
