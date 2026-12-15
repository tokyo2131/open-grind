<script lang="ts">
	import { onMount } from "svelte";

	import { showErrorToast } from "#lib/api/error-toast.ts";
	import { Button } from "#lib/components/ui/button/index.ts";
	import * as Item from "#lib/components/ui/item/index.ts";
	import Link from "#lib/components/ui/link/Link.svelte";
	import { Spinner } from "#lib/components/ui/spinner/index.ts";
	import { type PlainMessageKey, t } from "#lib/i18n/index.ts";
	import { pushFailures } from "#lib/push/error-copy.ts";
	import {
		cancelHelperPairing,
		followHelperState,
		type HelperState,
		helperState,
		turnOffHelper,
		turnOnHelper,
	} from "#lib/push/helper.ts";

	type HelperAction = {
		run: () => Promise<HelperState>;
		label: PlainMessageKey;
		failure: PlainMessageKey | null;
	};

	let { initialState }: { initialState: HelperState } = $props();

	const NOTIFICATIONS_GUIDE =
		"https://opengrind.org/guides/notifications#ios";

	const descriptionKeys = {
		notApplicable: "settings.notifications.helper.unavailable",
		unavailable: "settings.notifications.helper.unavailable",
		notInstalled: "settings.notifications.helper.notInstalled",
		off: "settings.notifications.helper.off",
		pairing: "settings.notifications.helper.pairing",
		paired: "settings.notifications.helper.paired",
		pairAgain: null,
		missing: "settings.notifications.helper.missing",
		stopped: pushFailures.relayStoppedUnverified,
		outdated: pushFailures.relayStoppedOutdated,
		damaged: pushFailures.relayStopped,
	} as const satisfies Record<HelperState, PlainMessageKey | null>;

	const turnOnAgain: HelperAction = {
		run: turnOnHelper,
		label: "settings.notifications.helper.actions.turnOnAgain",
		failure: pushFailures.enableFastMode,
	};

	const turnOff: HelperAction = {
		run: turnOffHelper,
		label: "settings.notifications.helper.actions.turnOff",
		failure: null,
	};

	const actions: Record<HelperState, HelperAction | null> = {
		notApplicable: null,
		unavailable: null,
		notInstalled: null,
		off: {
			run: turnOnHelper,
			label: "settings.notifications.helper.actions.turnOn",
			failure: pushFailures.enableFastMode,
		},
		pairing: {
			run: cancelHelperPairing,
			label: "common.actions.cancel",
			failure: null,
		},
		paired: turnOff,
		pairAgain: {
			run: turnOnHelper,
			label: "settings.notifications.helper.actions.pairAgain",
			failure: pushFailures.enableFastMode,
		},
		missing: turnOff,
		stopped: turnOnAgain,
		outdated: turnOnAgain,
		damaged: turnOnAgain,
	};

	let shown = $derived(initialState);
	let running = $state<HelperAction | null>(null);

	const description = $derived(descriptionKeys[shown]);
	const action = $derived(running ?? actions[shown]);

	let stateRevision = 0;
	onMount(() => {
		const unfollow = followHelperState((next) => {
			stateRevision++;
			shown = next;
		});
		function refreshOnReturn(): void {
			if (document.visibilityState !== "visible" || running !== null)
				return;
			const revision = ++stateRevision;
			void helperState()
				.then((next) => {
					if (stateRevision === revision && running === null)
						shown = next;
				})
				.catch(() => {});
		}
		document.addEventListener("visibilitychange", refreshOnReturn);
		window.addEventListener("focus", refreshOnReturn);
		return () => {
			stateRevision++;
			document.removeEventListener("visibilitychange", refreshOnReturn);
			window.removeEventListener("focus", refreshOnReturn);
			unfollow();
		};
	});

	async function perform(chosen: HelperAction): Promise<void> {
		if (running !== null) return;
		const revision = ++stateRevision;
		running = chosen;
		try {
			const next = await chosen.run();
			if (stateRevision === revision) shown = next;
		} catch (error) {
			showErrorToast({
				label: chosen.failure === null ? undefined : t(chosen.failure),
				error,
			});
			if (stateRevision === revision) {
				const next = await helperState().catch(() => null);
				if (next !== null && stateRevision === revision) shown = next;
			}
		} finally {
			running = null;
		}
	}
</script>

<Item.Root variant="outline">
	<Item.Content>
		<Item.Title>{t("settings.notifications.helper.title")}</Item.Title>
		{#if description !== null}
			<Item.Description class="line-clamp-none text-wrap">
				{t(description)}
				{#if shown === "notInstalled"}
					<Link href={NOTIFICATIONS_GUIDE} class="text-primary">
						{t("common.actions.learnMore")}
					</Link>
				{/if}
			</Item.Description>
		{/if}
	</Item.Content>
	{#if action !== null}
		<Item.Actions>
			{#if shown === "pairing" && running === null}
				<Spinner class="text-muted-foreground" aria-hidden="true" />
			{/if}
			<Button
				variant="outline"
				size="sm"
				disabled={running !== null}
				aria-busy={running !== null}
				onclick={() => void perform(action)}
			>
				{#if running !== null}
					<Spinner aria-hidden="true" />
				{/if}
				{t(action.label)}
			</Button>
		</Item.Actions>
	{/if}
</Item.Root>
