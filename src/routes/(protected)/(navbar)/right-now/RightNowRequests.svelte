<script lang="ts">
	import ChatCircleDotsIcon from "phosphor-svelte/lib/ChatCircleDotsIcon";
	import { onMount, tick } from "svelte";

	import {
		accountEpoch,
		isAccountEpochCurrent,
		registerAccountCache,
	} from "#lib/api/account-caches.ts";
	import {
		getReceivedRightNowRequests,
		updateRightNowRequest,
	} from "#lib/api/right-now/requests.ts";
	import Button from "#lib/components/ui/button/button.svelte";
	import * as ResponsiveDialog from "#lib/components/ui/responsive-dialog/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import type {
		ReceivedRightNowRequest,
		RightNowRequestDecision,
	} from "#lib/model/right-now/requests.ts";

	let {
		postId,
		allPosts = false,
	}: { postId: number | null; allPosts?: boolean } = $props();

	let scope = $state.raw<{
		postId: number | null;
		allPosts: boolean;
		epoch: number;
	} | null>(null);
	let requests = $state.raw<ReceivedRightNowRequest[]>([]);
	let pending = $state.raw<{
		request: ReceivedRightNowRequest;
		status: RightNowRequestDecision;
	} | null>(null);
	let action = $state<"load" | "respond" | null>(null);
	let feedback = $state<
		"loadFailed" | "decisionUncertain" | RightNowRequestDecision | null
	>(null);
	const rowNameId = $props.id();
	let refreshButton = $state<HTMLElement | null>(null);
	let cancelButton = $state<HTMLElement | null>(null);
	let listFocus: { id: number; decision: RightNowRequestDecision } | null =
		null;

	function close() {
		listFocus = null;
		scope = null;
		requests = [];
		pending = null;
		action = null;
		feedback = null;
	}

	function isCurrent(candidate: NonNullable<typeof scope>): boolean {
		return (
			scope === candidate &&
			candidate.postId === postId &&
			candidate.allPosts === allPosts &&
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
		if (scope && (scope.postId !== postId || scope.allPosts !== allPosts))
			close();
	});

	async function refresh() {
		const candidate = scope;
		if (candidate === null || !isCurrent(candidate) || action !== null)
			return;
		feedback = null;
		action = "load";
		pending = null;
		requests = [];
		try {
			const rows = await getReceivedRightNowRequests();
			if (isCurrent(candidate)) {
				const unique = new Map(
					rows
						.filter(
							(row) =>
								(candidate.allPosts ||
									row.postId === candidate.postId) &&
								row.status === "PENDING",
						)
						.map((row) => [row.id, row]),
				);
				requests = [...unique.values()];
			}
		} catch {
			if (isCurrent(candidate)) feedback = "loadFailed";
		} finally {
			if (isCurrent(candidate)) action = null;
		}
	}

	function open() {
		if ((!allPosts && postId === null) || scope) return;
		scope = { postId, allPosts, epoch: accountEpoch() };
		void refresh();
	}

	async function choose(
		request: ReceivedRightNowRequest,
		status: RightNowRequestDecision,
	) {
		if (
			scope === null ||
			!isCurrent(scope) ||
			action ||
			!requests.includes(request)
		)
			return;
		const candidate = scope;
		const choice = { request, status };
		pending = choice;
		listFocus = { id: request.id, decision: status };
		await tick();
		if (isCurrent(candidate) && pending === choice) cancelButton?.focus();
	}

	async function cancel() {
		const candidate = scope;
		const origin = listFocus;
		pending = null;
		listFocus = null;
		await tick();
		if (!candidate || !isCurrent(candidate) || pending || !origin) return;
		document
			.getElementById(`${rowNameId}-${origin.id}-${origin.decision}`)
			?.focus();
	}

	async function respond() {
		const candidate = scope;
		const choice = pending;
		if (
			candidate === null ||
			!isCurrent(candidate) ||
			choice === null ||
			action !== null ||
			!requests.includes(choice.request)
		)
			return;
		action = "respond";
		feedback = null;
		try {
			await updateRightNowRequest({
				requestId: choice.request.id,
				status: choice.status,
			});
			if (!isCurrent(candidate)) return;
			requests = requests.filter((row) => row.id !== choice.request.id);
			feedback = choice.status;
		} catch {
			if (!isCurrent(candidate)) return;
			// A response can be lost after the server accepted the request.
			// Make the user re-read the queue rather than repeating it.
			requests = [];
			feedback = "decisionUncertain";
		} finally {
			if (isCurrent(candidate)) {
				pending = null;
				action = null;
				await tick();
				if (isCurrent(candidate)) refreshButton?.focus();
			}
		}
	}
</script>

{#if postId !== null || allPosts}
	<Button
		class={{
			"min-h-11 w-full justify-start gap-2": allPosts,
			"h-11 w-11 shrink-0 p-0": !allPosts,
		}}
		variant="secondary"
		aria-label={t("browse.rightNow.requests.title")}
		aria-haspopup="dialog"
		aria-expanded={scope !== null}
		onclick={open}
	>
		<ChatCircleDotsIcon aria-hidden="true" />
		{#if allPosts}{t("browse.rightNow.requests.title")}{/if}
	</Button>
{/if}
<ResponsiveDialog.Root
	bind:open={
		() => scope !== null,
		(next) => {
			if (!next) close();
		}
	}
>
	<ResponsiveDialog.Content class="flex flex-col" data-autofocus>
		<ResponsiveDialog.Header>
			<ResponsiveDialog.Title
				>{t("browse.rightNow.requests.title")}</ResponsiveDialog.Title
			>
			<ResponsiveDialog.Description
				>{t(
					allPosts
						? "chat.conversations.rightNowRequestsDescription"
						: "browse.rightNow.requests.description",
				)}</ResponsiveDialog.Description
			>
		</ResponsiveDialog.Header>
		<ResponsiveDialog.Body
			class="flex flex-col gap-3 px-3 py-2"
			aria-busy={action !== null}
		>
			{#if action === "load"}
				<p role="status">{t("common.spinner.a11y.loading")}</p>
			{:else if feedback === "loadFailed" || feedback === "decisionUncertain"}
				<p role="alert">
					{t(
						feedback === "loadFailed"
							? "browse.rightNow.requests.loadFailed"
							: "browse.rightNow.requests.decisionUncertain",
					)}
				</p>
			{:else}
				{#if feedback}
					<p role="status">
						{t(
							feedback === "ACCEPTED"
								? "browse.rightNow.requests.accepted"
								: "browse.rightNow.requests.declined",
						)}
					</p>
				{/if}
				{#if pending}
					<bdi class="block font-medium" translate="no"
						>{pending.request.displayName ||
							t("browse.rightNow.requests.unnamed")}</bdi
					>
					<p>
						{t(
							pending.status === "ACCEPTED"
								? "browse.rightNow.requests.confirmAccept"
								: "browse.rightNow.requests.confirmDecline",
						)}
					</p>
					<div class="flex flex-wrap gap-2">
						<Button
							disabled={action !== null}
							onclick={() => void respond()}
						>
							{t(
								pending.status === "ACCEPTED"
									? "browse.rightNow.requests.accept"
									: "browse.rightNow.requests.decline",
							)}
						</Button>
						<Button
							disabled={action !== null}
							variant="outline"
							bind:ref={cancelButton}
							onclick={() => void cancel()}
							>{t("common.actions.cancel")}</Button
						>
					</div>
				{:else if requests.length === 0}
					<p>{t("browse.rightNow.requests.empty")}</p>
				{:else}
					<ul class="divide-y divide-border">
						{#each requests as request (request.id)}
							<li class="flex flex-wrap items-center gap-2 py-2">
								<span
									id={`${rowNameId}-${request.id}`}
									class="min-w-0 flex-1 wrap-anywhere"
									translate="no"
									>{request.displayName ||
										t(
											"browse.rightNow.requests.unnamed",
										)}</span
								>
								<Button
									id={`${rowNameId}-${request.id}-ACCEPTED`}
									aria-describedby={`${rowNameId}-${request.id}`}
									size="sm"
									onclick={() =>
										void choose(request, "ACCEPTED")}
									>{t(
										"browse.rightNow.requests.accept",
									)}</Button
								>
								<Button
									id={`${rowNameId}-${request.id}-REJECTED`}
									aria-describedby={`${rowNameId}-${request.id}`}
									size="sm"
									variant="outline"
									onclick={() =>
										void choose(request, "REJECTED")}
									>{t(
										"browse.rightNow.requests.decline",
									)}</Button
								>
							</li>
						{/each}
					</ul>
				{/if}
			{/if}
		</ResponsiveDialog.Body>
		<ResponsiveDialog.Footer>
			<Button
				bind:ref={refreshButton}
				disabled={action !== null || pending !== null}
				variant="outline"
				onclick={() => void refresh()}
				>{t("browse.rightNow.requests.refresh")}</Button
			>
			<Button variant="secondary" onclick={close}
				>{t("common.actions.close")}</Button
			>
		</ResponsiveDialog.Footer>
	</ResponsiveDialog.Content>
</ResponsiveDialog.Root>
