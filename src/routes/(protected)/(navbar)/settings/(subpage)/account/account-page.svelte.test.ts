// @vitest-environment jsdom

import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { deleteAccount, signOut, showErrorToast } = vi.hoisted(() => ({
	deleteAccount: vi.fn<() => Promise<void>>(),
	signOut: vi.fn<() => Promise<void>>(),
	showErrorToast: vi.fn(),
}));

vi.mock("#lib/api/settings/account.ts", () => ({ deleteAccount }));
vi.mock("#lib/api/sign-out.ts", () => ({ signOut }));
vi.mock("#lib/api/error-toast.ts", () => ({ showErrorToast }));

import { runningOn } from "#lib/test/platform.ts";
import AccountPage from "./+page.svelte";

const deleteRow = () => screen.getByRole("button", { name: "Delete account" });

async function confirmDelete() {
	await fireEvent.click(deleteRow());
	const dialog = await screen.findByRole("alertdialog");
	await fireEvent.click(
		within(dialog).getByRole("button", { name: "Delete account" }),
	);
}

beforeEach(() => {
	runningOn("android");
	vi.clearAllMocks();
	deleteAccount.mockResolvedValue(undefined);
	signOut.mockResolvedValue(undefined);
	render(AccountPage);
});

afterEach(cleanup);

describe("account settings", () => {
	it("opens email, password, and privacy instead of an unimplemented notice", () => {
		expect(
			screen.getByRole("link", { name: "Email" }).getAttribute("href"),
		).toBe("/settings/account/email");
		expect(
			screen.getByRole("link", { name: "Password" }).getAttribute("href"),
		).toBe("/settings/account/password");
		expect(
			screen.getByRole("link", { name: "Privacy" }).getAttribute("href"),
		).toBe("/settings/account/privacy");
		expect(screen.queryByText(/aren’t implemented yet/)).toBeNull();
	});

	it("asks before deleting, then deletes the account and signs out", async () => {
		await fireEvent.click(deleteRow());
		expect(screen.getByRole("alertdialog")).toBeTruthy();

		await fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

		expect(deleteAccount).not.toHaveBeenCalled();
		await vi.waitFor(() =>
			expect(screen.queryByRole("alertdialog")).toBeNull(),
		);

		await confirmDelete();

		await vi.waitFor(() => expect(deleteAccount).toHaveBeenCalledOnce());
		expect(signOut).toHaveBeenCalledOnce();
	});

	it("keeps the signed-in session when deletion fails", async () => {
		deleteAccount.mockRejectedValueOnce(new Error("no"));

		await confirmDelete();

		await vi.waitFor(() =>
			expect(showErrorToast).toHaveBeenCalledWith(
				expect.objectContaining({ label: "Couldn’t delete account" }),
			),
		);
		expect(signOut).not.toHaveBeenCalled();
		await vi.waitFor(() =>
			expect(screen.queryByRole("alertdialog")).toBeNull(),
		);

		await confirmDelete();

		await vi.waitFor(() => expect(deleteAccount).toHaveBeenCalledTimes(2));
		expect(signOut).toHaveBeenCalledOnce();
	});

	it("ignores a second confirmation while deletion is in flight", async () => {
		let release: () => void = () => {};
		deleteAccount.mockImplementation(
			() =>
				new Promise<void>((resolve) => {
					release = resolve;
				}),
		);

		await fireEvent.click(deleteRow());
		const dialog = await screen.findByRole("alertdialog");
		const confirm = within(dialog).getByRole("button", {
			name: "Delete account",
		});
		await fireEvent.click(confirm);
		await fireEvent.click(confirm);

		expect(deleteAccount).toHaveBeenCalledOnce();
		expect(confirm.hasAttribute("disabled")).toBe(true);
		expect(screen.getByRole("alertdialog")).toBeTruthy();

		release();

		await vi.waitFor(() => expect(signOut).toHaveBeenCalledOnce());
	});

	it("does not report a successful deletion as a failure when signing out fails", async () => {
		signOut.mockRejectedValueOnce(new Error("navigation"));

		await confirmDelete();

		await vi.waitFor(() => expect(signOut).toHaveBeenCalledOnce());
		expect(deleteAccount).toHaveBeenCalledOnce();
		expect(showErrorToast).toHaveBeenCalledOnce();
		expect(showErrorToast.mock.calls[0]?.[0]).not.toMatchObject({
			label: "Couldn’t delete account",
		});
		await vi.waitFor(() =>
			expect(screen.queryByRole("alertdialog")).toBeNull(),
		);
	});
});
