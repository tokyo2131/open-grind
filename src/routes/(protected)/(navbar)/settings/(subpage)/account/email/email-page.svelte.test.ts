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

import { clearAccountCaches } from "#lib/api/account-caches.ts";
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

	it("drops a whitespace-only address and sends a long mixed-case address with the password untrimmed", async () => {
		await typeInto("New email", "   ");

		expect(
			screen.queryByRole("button", { name: "Save changes" }),
		).toBeNull();
		expect(screen.queryByText("Enter an email address")).toBeNull();

		await typeInto("New email", "用户@example.com");

		expect(screen.getByText("Enter an email address")).toBeTruthy();
		expect(save().hasAttribute("disabled")).toBe(true);
		expect(updateEmail).not.toHaveBeenCalled();

		const address = `${"a".repeat(80)}@Example.com`;
		await typeInto("New email", `  ${address}  `);
		await fireEvent.input(screen.getByLabelText("Password"), {
			target: { value: "  current  " },
		});

		await fireEvent.click(save());

		await vi.waitFor(() =>
			expect(updateEmail).toHaveBeenCalledExactlyOnceWith({
				email: address,
				password: "  current  ",
			}),
		);
	});

	it("sends the change once while a save is already in flight", async () => {
		let release: () => void = () => {};
		updateEmail.mockImplementation(
			() =>
				new Promise<void>((resolve) => {
					release = resolve;
				}),
		);
		await typeInto("New email", "next@example.com");
		await fireEvent.input(screen.getByLabelText("Password"), {
			target: { value: "current" },
		});

		await fireEvent.click(save());
		await fireEvent.click(save());

		expect(updateEmail).toHaveBeenCalledOnce();
		expect(save().hasAttribute("disabled")).toBe(true);

		release();

		await vi.waitFor(() =>
			expect(success).toHaveBeenCalledWith("Email updated"),
		);
	});

	it("does not dispatch old credentials from a form that survived account reset", async () => {
		await typeInto("New email", "synthetic@example.com");
		const secret = screen.getByLabelText("Password");
		await fireEvent.input(secret, {
			target: { value: "synthetic password" },
		});
		const oldForm = secret.closest("form")!;
		clearAccountCaches();
		await fireEvent.submit(oldForm);
		expect(updateEmail).not.toHaveBeenCalled();
		expect(secret).toHaveProperty("value", "");
	});

	it("clears a prior account’s draft and ignores its delayed result", async () => {
		const reply = Promise.withResolvers<void>();
		updateEmail.mockReturnValueOnce(reply.promise);
		await typeInto("New email", "synthetic@example.com");
		await fireEvent.input(screen.getByLabelText("Password"), {
			target: { value: "synthetic password" },
		});
		await fireEvent.click(save());
		clearAccountCaches();
		reply.resolve();
		await reply.promise;
		expect(screen.getByLabelText("Password")).toHaveProperty("value", "");
		expect(
			screen.getByRole("textbox", { name: "New email" }),
		).toHaveProperty("value", "");
		expect(success).not.toHaveBeenCalled();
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
