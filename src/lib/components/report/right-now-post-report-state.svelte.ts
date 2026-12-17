import { afterNavigate } from "$app/navigation";
import { onDestroy } from "svelte";
import { toast } from "svelte-sonner";

import {
	accountEpoch,
	isAccountEpochCurrent,
	registerAccountCache,
} from "#lib/api/account-caches.ts";
import { showErrorToast } from "#lib/api/error-toast.ts";
import { getRightNowPostReport } from "#lib/api/safety/reports.ts";
import { t } from "#lib/i18n/index.ts";
import { formatTimeRelativeCustom } from "#lib/util/format-time.ts";
import { Generation } from "#lib/util/generation.ts";
import type { RightNowPostId } from "#lib/model/safety/reports.ts";
import type { Profile } from "#lib/model/users/profiles.ts";
import type { ReportTarget } from "./report-request";

export class RightNowPostReportState {
	open = $state(false);
	target: ReportTarget | null = $state(null);

	readonly #checks = new Generation();
	readonly #account = accountEpoch();
	#disposed = false;

	cancelPending(): void {
		this.#checks.next();
	}

	dispose(): void {
		this.#disposed = true;
		this.cancelPending();
		this.open = false;
		this.target = null;
	}

	#active(): boolean {
		return !this.#disposed && isAccountEpochCurrent(this.#account);
	}

	async request({
		postId,
		profileId,
		beforeOpen,
	}: {
		postId: RightNowPostId;
		profileId: Profile["profileId"] | null;
		beforeOpen?: () => void;
	}): Promise<void> {
		if (!this.#active()) return;
		const check = this.#checks.next();
		const path =
			typeof window === "undefined"
				? undefined
				: window.location.pathname;
		const isCurrent = () =>
			this.#active() &&
			!this.#checks.isStale(check) &&
			(path === undefined || window.location.pathname === path);
		try {
			const earlier = await getRightNowPostReport({ postId, profileId });
			if (!isCurrent()) return;
			if (earlier !== null) {
				toast(t("profile.report.rightNowPost.alreadyReported"), {
					description:
						earlier.createTime === null
							? t(
									"profile.report.rightNowPost.awaitingModeration",
								)
							: t(
									"profile.report.rightNowPost.awaitingModerationSince",
									{
										time: formatTimeRelativeCustom(
											earlier.createTime,
										),
									},
								),
				});
				return;
			}
		} catch (error) {
			if (!isCurrent()) return;
			console.error(error);
			showErrorToast({
				label: t("profile.report.rightNowPost.errors.checkFailed"),
				error,
			});
			return;
		}
		beforeOpen?.();
		if (!isCurrent()) return;
		this.target = { kind: "rightNowPost", postId, profileId };
		this.open = true;
	}
}

/** Both feed and profile surfaces own the lookup for their mounted lifetime. */
export function ownRightNowPostReportState(): RightNowPostReportState {
	const report = new RightNowPostReportState();
	const unregister = registerAccountCache({ reset: () => report.dispose() });
	// The tab stack can retain the feed after navigation.
	afterNavigate(({ from, to }) => {
		if (from && from.url.pathname !== to?.url.pathname)
			report.cancelPending();
	});
	onDestroy(() => {
		unregister();
		report.dispose();
	});
	return report;
}
