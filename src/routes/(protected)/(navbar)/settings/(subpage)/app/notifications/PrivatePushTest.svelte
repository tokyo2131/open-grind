<script lang="ts">
	import { onMount } from "svelte";

	import { currentPlatform } from "#lib/platform/os.ts";
	import {
		preparePrivatePushTest,
		privatePushTestAvailable,
	} from "./private-push-test.ts";

	let privateTestAvailable = $state(false);
	let privateTestBusy = $state(false);
	let privateTestError = $state("");
	let privateTestPrepared = $state(false);

	onMount(() => {
		if (currentPlatform() !== "ios") return;
		let active = true;
		void privatePushTestAvailable()
			.then((available) => {
				if (active) privateTestAvailable = available;
			})
			.catch(() => {});
		return () => {
			active = false;
		};
	});

	async function startPrivateTest() {
		if (!privateTestAvailable || privateTestBusy) return;
		privateTestBusy = true;
		privateTestError = "";
		privateTestPrepared = false;
		try {
			await preparePrivatePushTest();
			privateTestPrepared = true;
		} catch (error) {
			privateTestError =
				typeof error === "string"
					? error
					: "Could not start the private push test.";
		} finally {
			privateTestBusy = false;
		}
	}
</script>

{#if privateTestAvailable}
	<section
		class="my-3 grid gap-3 rounded-xl bg-card p-4"
		aria-label="Private Apple push test"
	>
		<h2 class="font-semibold">Apple push diagnostic</h2>
		<p class="text-sm text-muted-foreground">
			Internal test only. This prepares a device token for Apple’s console.
			It does not enable message or tap notifications.
		</p>
		<button
			type="button"
			class="min-h-11 w-full rounded-lg bg-secondary px-4 text-sm font-medium text-secondary-foreground disabled:opacity-50"
			disabled={privateTestBusy}
			onclick={() => void startPrivateTest()}
		>
			{privateTestBusy
				? "Requesting permission…"
				: "Prepare Apple push test"}
		</button>
		{#if privateTestPrepared}
			<p role="status" class="text-sm text-muted-foreground">The native prompt was opened. Apple delivery remains unverified until a test notification arrives.</p>
		{/if}
		{#if privateTestError}
			<p role="alert" class="text-sm">{privateTestError}</p>
		{/if}
	</section>
{/if}
