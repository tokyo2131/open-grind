// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";

import type { Profile } from "#lib/model/users/profiles.ts";
import Distance from "./Distance.svelte";
import { fullProfile, OUR_ID } from "./pager/profile-pager-test-helpers";
import { ProfileState } from "./profile-state.svelte";
import ProfileBody from "./ProfileBody.svelte";

afterEach(() => cleanup());

const PROFILE_ID = 100002;

function statusRow(overrides: Partial<Profile>): Element | null {
	const profile = { ...fullProfile({ profileId: PROFILE_ID }), ...overrides };
	const profileState = new ProfileState({
		profileId: PROFILE_ID,
		ourProfileId: OUR_ID,
		fetched: { profile, note: null },
	});
	const { container } = render(ProfileBody, { props: { profileState } });
	return container.querySelector("[data-slot=profile-status-row]");
}

describe("Distance", () => {
	it("shows a distance under a kilometre in metres beside the arrow icon", () => {
		const { container } = render(Distance, { props: { distance: 245 } });

		expect(container.textContent?.trim()).toBe("245 m");
		expect(container.querySelector("svg")).not.toBeNull();
	});

	it("shows a longer distance in kilometres", () => {
		const { container } = render(Distance, { props: { distance: 1234 } });

		expect(container.textContent?.trim()).toBe("1.2 km");
	});

	it("keeps the value on one line so it never wraps mid-figure", () => {
		const { container } = render(Distance, { props: { distance: 5000 } });

		expect(container.querySelector("span")?.className).toContain(
			"whitespace-nowrap",
		);
	});

	it("renders nothing when the profile hides its distance", () => {
		const { container } = render(Distance, { props: { distance: null } });

		expect(container.textContent?.trim()).toBe("");
		expect(container.querySelector("svg")).toBeNull();
	});

	it("is visible in a full profile's status row when the server sends one", () => {
		const row = statusRow({ distance: 245 });

		expect(row?.textContent).toContain("245 m");
	});

	it("leaves the status row without a distance when the server sends none", () => {
		const row = statusRow({ distance: null });

		expect(row?.textContent).not.toMatch(/\d+(\.\d+)? (m|km)\b/);
	});
});
