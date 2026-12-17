// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import ReportSheet from "./ReportSheet.svelte";

const { report, toast } = vi.hoisted(() => ({
	report: vi.fn(),
	toast: vi.fn(),
}));
vi.mock("#lib/api/safety/reports.ts", () => ({
	reportProfile: report,
	reportRightNowPost: vi.fn(),
}));
vi.mock("#lib/api/error-toast.ts", () => ({ showErrorToast: toast }));

const dialog = () => screen.getByRole("dialog");
const submit = () =>
	screen.getByRole<HTMLButtonElement>("button", { name: "Submit report" });
const reason = () => screen.getByRole("radio", { name: "Spam" });
const target = { kind: "profile", profileId: 42 } as const;
const replacement = { kind: "profile", profileId: 43 } as const;

function holdReport() {
	let finish!: () => void;
	let refuse!: (error: Error) => void;
	report.mockImplementationOnce(
		() =>
			new Promise<void>((resolve, reject) => {
				finish = resolve;
				refuse = reject;
			}),
	);
	return {
		finish: () => finish(),
		refuse: () => refuse(new Error("offline")),
	};
}

async function send() {
	await fireEvent.click(reason());
	await fireEvent.click(submit());
}
async function settle() {
	await Promise.resolve();
	await tick();
}

beforeEach(() => {
	report.mockReset().mockResolvedValue(undefined);
	toast.mockReset();
	vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

it("discards a target's unsent details when the report target changes in place", async () => {
	const page = render(ReportSheet, { props: { open: true, target } });
	await fireEvent.click(screen.getByRole("radio", { name: "Impersonation" }));
	await fireEvent.input(screen.getByRole("textbox"), {
		target: { value: "First subject only" },
	});
	await page.rerender({ target: replacement });
	expect(dialog().getAttribute("aria-labelledby")).toBeTruthy();
	expect(screen.queryByRole("textbox")).toBeNull();
	expect(submit().disabled).toBe(true);
	expect(report).not.toHaveBeenCalled();
});

it("cannot show an old confirmation or move focus into a replacement report", async () => {
	const old = holdReport();
	const page = render(ReportSheet, { props: { open: true, target } });
	await send();
	expect(report).toHaveBeenCalledOnce();
	await page.rerender({ target: replacement });
	reason().focus();
	old.finish();
	await settle();
	expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
	expect(document.activeElement).toBe(reason());

	await send();
	await screen.findByRole("button", { name: "Done" });
	expect(report.mock.calls.map(([request]) => request.profileId)).toEqual([
		42, 43,
	]);
});

it("keeps a replacement submission pending when the former answer finishes", async () => {
	const old = holdReport();
	const page = render(ReportSheet, { props: { open: true, target } });
	await send();
	const next = holdReport();
	await page.rerender({ target: replacement });
	await send();
	old.finish();
	await settle();
	expect(report).toHaveBeenCalledTimes(2);
	expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
	expect(submit().disabled).toBe(true);
	next.finish();
	await screen.findByRole("button", { name: "Done" });
});

it("does not show a failure after its report is no longer open", async () => {
	const old = holdReport();
	const page = render(ReportSheet, { props: { open: true, target } });
	await send();
	await page.rerender({ open: false });
	old.refuse();
	await settle();
	expect(toast).not.toHaveBeenCalled();
});

it("clears the dialog and ignores the old reply on account reset", async () => {
	const old = holdReport();
	render(ReportSheet, { props: { open: true, target } });
	await send();
	clearAccountCaches();
	await tick();
	old.finish();
	await settle();
	await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(toast).not.toHaveBeenCalled();
});

it("lets a replacement account report the same target without waiting for the old account", async () => {
	const old = holdReport();
	const page = render(ReportSheet, { props: { open: true, target } });
	await send();
	clearAccountCaches();
	await page.rerender({ open: false });
	await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	await page.rerender({ open: true });
	await send();
	const done = await screen.findByRole("button", { name: "Done" });
	old.refuse();
	await settle();

	expect(report).toHaveBeenCalledTimes(2);
	expect(document.activeElement).toBe(done);
	expect(toast).not.toHaveBeenCalled();
});
