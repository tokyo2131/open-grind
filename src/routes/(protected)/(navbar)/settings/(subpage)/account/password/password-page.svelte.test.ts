// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { updatePassword, showErrorToast, success } = vi.hoisted(() => ({
	updatePassword: vi.fn<() => Promise<void>>(),
	showErrorToast: vi.fn(),
	success: vi.fn(),
}));

vi.mock("#lib/api/settings/account.ts", () => ({ updatePassword }));
vi.mock("#lib/api/error-toast.ts", () => ({ showErrorToast }));
vi.mock("svelte-sonner", () => ({ toast: { success } }));

import { tick } from "svelte";

import { runningOn } from "#lib/test/platform.ts";
import PasswordPage from "./+page.svelte";

const save = () => screen.getByRole("button", { name: "Save changes" });

function field(name: string) {
	return screen.getByLabelText(name, { exact: true });
}

async function fill({
	current,
	next,
	confirm,
}: {
	current: string;
	next: string;
	confirm: string;
}) {
	await fireEvent.input(field("Current password"), {
		target: { value: current },
	});
	await fireEvent.input(field("New password"), { target: { value: next } });
	await fireEvent.input(field("Confirm new password"), {
		target: { value: confirm },
	});
}

beforeEach(() => {
	runningOn("macos");
	vi.clearAllMocks();
	updatePassword.mockResolvedValue(undefined);
	render(PasswordPage);
});

afterEach(cleanup);

describe("the password setting", () => {
	it("refuses a repeat of the current password and a confirmation that differs", async () => {
		await fill({ current: "current", next: "current", confirm: "current" });

		expect(screen.getByText("Choose a different password")).toBeTruthy();
		expect(save().hasAttribute("disabled")).toBe(true);

		await fill({
			current: "current",
			next: "replacement",
			confirm: "other",
		});

		expect(screen.getByText("Those passwords don’t match")).toBeTruthy();
		expect(save().hasAttribute("disabled")).toBe(true);
		expect(updatePassword).not.toHaveBeenCalled();
	});

	it("treats a different case, a trailing space, and non-ascii text as a new password", async () => {
		await fill({ current: "Secret", next: "secret", confirm: "secret" });

		expect(screen.queryByText("Choose a different password")).toBeNull();
		expect(save().hasAttribute("disabled")).toBe(false);

		await fill({ current: "secret", next: "secret ", confirm: "secret " });
		await fireEvent.click(save());

		await vi.waitFor(() =>
			expect(updatePassword).toHaveBeenCalledExactlyOnceWith({
				currentPassword: "secret",
				newPassword: "secret ",
			}),
		);

		updatePassword.mockClear();
		await fill({
			current: "現在のパスワード",
			next: "新しいパスワード",
			confirm: "新しいパスワード",
		});
		await fireEvent.click(save());

		await vi.waitFor(() =>
			expect(updatePassword).toHaveBeenCalledExactlyOnceWith({
				currentPassword: "現在のパスワード",
				newPassword: "新しいパスワード",
			}),
		);
	});

	it("sends the change once while a save is already in flight", async () => {
		let release: () => void = () => {};
		updatePassword.mockImplementation(
			() =>
				new Promise<void>((resolve) => {
					release = resolve;
				}),
		);
		await fill({
			current: "current",
			next: "replacement",
			confirm: "replacement",
		});

		await fireEvent.click(save());
		await fireEvent.click(save());

		expect(updatePassword).toHaveBeenCalledOnce();
		expect(save().hasAttribute("disabled")).toBe(true);

		release();

		await vi.waitFor(() =>
			expect(success).toHaveBeenCalledWith("Password updated"),
		);
		expect(field("New password")).toHaveProperty("value", "");
		expect(field("Confirm new password")).toHaveProperty("value", "");
	});

	it("sends the current and new passwords and clears them", async () => {
		await fill({
			current: "current",
			next: "replacement",
			confirm: "replacement",
		});

		await fireEvent.click(save());

		await vi.waitFor(() =>
			expect(updatePassword).toHaveBeenCalledExactlyOnceWith({
				currentPassword: "current",
				newPassword: "replacement",
			}),
		);
		expect(success).toHaveBeenCalledWith("Password updated");
		expect(field("Current password")).toHaveProperty("value", "");
	});

	it("drops secret drafts on background and ignores a delayed refusal", async () => {
		const reply = Promise.withResolvers<void>();
		updatePassword.mockReturnValueOnce(reply.promise);
		await fill({
			current: "synthetic old",
			next: "synthetic new",
			confirm: "synthetic new",
		});
		await fireEvent.click(save());
		const hidden = vi
			.spyOn(document, "hidden", "get")
			.mockReturnValue(true);
		try {
			document.dispatchEvent(new Event("visibilitychange"));
			await tick();
			expect(field("Current password")).toHaveProperty("value", "");
			expect(field("New password")).toHaveProperty("value", "");
			expect(field("Confirm new password")).toHaveProperty("value", "");
		} finally {
			hidden.mockRestore();
			document.dispatchEvent(new Event("visibilitychange"));
			reply.reject(new Error("synthetic refusal"));
			await reply.promise.catch(() => {});
		}
		expect(showErrorToast).not.toHaveBeenCalled();
	});

	it("keeps the typed passwords when the update fails", async () => {
		updatePassword.mockRejectedValueOnce(new Error("wrong"));
		await fill({
			current: "current",
			next: "replacement",
			confirm: "replacement",
		});

		await fireEvent.click(save());

		await vi.waitFor(() =>
			expect(showErrorToast).toHaveBeenCalledWith(
				expect.objectContaining({ label: "Couldn’t update password" }),
			),
		);
		expect(field("New password")).toHaveProperty("value", "replacement");
	});
});
