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
		try {
			await preparePrivatePushTest();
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
		class="mx-4 my-3 grid gap-2 rounded-lg border p-3"
		aria-label="Private Apple push test"
	>
		<p class="text-sm text-muted-foreground">
			Tests Apple delivery to this iPhone only. Your normal notification
			setup won’t change.
		</p>
		<button
			type="button"
			class="min-h-11 w-fit rounded-lg bg-secondary px-4 text-sm font-medium disabled:opacity-50"
			disabled={privateTestBusy}
			onclick={() => void startPrivateTest()}
		>
			{privateTestBusy
				? "Requesting permission…"
				: "Prepare Apple push test"}
		</button>
		{#if privateTestError}
			<p role="alert" class="text-sm">{privateTestError}</p>
		{/if}
	</section>
{/if}
