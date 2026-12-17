<script lang="ts">
	import { Button } from "#lib/components/ui/button/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import type { FailedTextEditResult } from "../../message-composer/failed-text-editor";

	let { edit }: { edit: () => FailedTextEditResult } = $props();
	let result: FailedTextEditResult | null = $state(null);
</script>

<div class="me-3 flex flex-col items-end text-right">
	<Button
		type="button"
		variant="ghost"
		class="min-h-11"
		onclick={() => (result = edit())}
	>
		{t("chat.message.failedTextRecovery.edit")}
	</Button>
	<p role="status" class="text-xs text-muted-foreground">
		{#if result !== null}
			{t(`chat.message.failedTextRecovery.${result}`)}
		{/if}
	</p>
</div>
