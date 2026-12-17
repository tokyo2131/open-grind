<script lang="ts">
	import { onMount } from "svelte";

	import {
		accountEpoch,
		isAccountEpochCurrent,
		registerAccountCache,
	} from "#lib/api/account-caches.ts";
	import {
		getSentRightNowRequests,
		sendRightNowRequest,
	} from "#lib/api/right-now/requests.ts";
	import Button from "#lib/components/ui/button/button.svelte";
	import * as ResponsiveDialog from "#lib/components/ui/responsive-dialog/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import { now } from "#lib/util/clock.ts";

	let { postId, expiresAt }: { postId: number; expiresAt: number } = $props();

	type Stage =
		| "loading"
		| "ready"
		| "sending"
		| "sent"
		| "unknown"
		| "expired"
		| "loadFailed"
		| "PENDING"
		| "ACCEPTED"
		| "REJECTED";
	let scope = $state.raw<{ postId: number; epoch: number } | null>(null);
	let stage = $state<Stage>("loading");

	function close() {
		scope = null;
		stage = "loading";
	}

	function isCurrent(candidate: NonNullable<typeof scope>): boolean {
		return (
			scope === candidate &&
			candidate.postId === postId &&
			isAccountEpochCurrent(candidate.epoch)
		);
	}

	onMount(() => {
		const release = registerAccountCache({ reset: close });
		return () => {
			close();
			release();
		};
	});

	$effect(() => {
		if (scope && scope.postId !== postId) close();
	});

	async function open() {
		if (scope !== null) return;
		const candidate = { postId, epoch: accountEpoch() };
		scope = candidate;
		if (expiresAt <= now()) {
			stage = "expired";
			return;
		}
		try {
			const queue = await getSentRightNowRequests();
			if (!isCurrent(candidate)) return;
			const previous = queue
				.filter((row) => row.postId === candidate.postId)
				.toSorted((left, right) => right.updatedAt - left.updatedAt)[0];
			stage =
				expiresAt <= now() ? "expired" : (previous?.status ?? "ready");
		} catch {
			if (isCurrent(candidate)) stage = "loadFailed";
		}
	}

	async function send() {
		const candidate = scope;
		if (!candidate || !isCurrent(candidate) || stage !== "ready") return;
		if (expiresAt <= now()) {
			stage = "expired";
			return;
		}
		stage = "sending";
		try {
			await sendRightNowRequest(candidate.postId);
			if (isCurrent(candidate)) stage = "sent";
		} catch {
			if (isCurrent(candidate)) stage = "unknown";
		}
	}

	const messages = {
		loading: "common.spinner.a11y.loading",
		ready: "browse.rightNow.requests.sendDisclosure",
		sending: "browse.rightNow.requests.sending",
		sent: "browse.rightNow.requests.sent",
		unknown: "browse.rightNow.requests.sendUncertain",
		expired: "browse.rightNow.requests.expired",
		loadFailed: "browse.rightNow.requests.outboxFailed",
		PENDING: "browse.rightNow.requests.waiting",
		ACCEPTED: "browse.rightNow.requests.alreadyAccepted",
		REJECTED: "browse.rightNow.requests.alreadyDeclined",
	} as const;
</script>

<Button
	size="sm"
	variant="outline"
	aria-haspopup="dialog"
	aria-expanded={scope !== null}
	onclick={() => void open()}
>
	{t("browse.rightNow.requests.askToChat")}
</Button>

<ResponsiveDialog.Root
	bind:open={
		() => scope !== null,
		(next) => {
			if (!next) close();
		}
	}
	dismissible={stage !== "sending"}
>
	<ResponsiveDialog.Content class="flex flex-col" data-autofocus>
		<ResponsiveDialog.Header>
			<ResponsiveDialog.Title
				>{t(
					"browse.rightNow.requests.askToChat",
				)}</ResponsiveDialog.Title
			>
			<ResponsiveDialog.Description
				>{t(
					"browse.rightNow.requests.sendDescription",
				)}</ResponsiveDialog.Description
			>
		</ResponsiveDialog.Header>
		<ResponsiveDialog.Body class="px-3 py-2">
			<p
				role={stage === "unknown" || stage === "loadFailed"
					? "alert"
					: "status"}
			>
				{t(messages[stage])}
			</p>
		</ResponsiveDialog.Body>
		<ResponsiveDialog.Footer>
			{#if stage === "ready"}
				<Button onclick={() => void send()}
					>{t("browse.rightNow.requests.send")}</Button
				>
			{/if}
			<Button
				variant="outline"
				disabled={stage === "sending"}
				onclick={close}
			>
				{t(
					stage === "ready"
						? "common.actions.cancel"
						: "common.actions.close",
				)}
			</Button>
		</ResponsiveDialog.Footer>
	</ResponsiveDialog.Content>
</ResponsiveDialog.Root>
