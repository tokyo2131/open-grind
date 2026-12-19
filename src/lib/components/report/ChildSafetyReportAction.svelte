<script lang="ts">
	import ShieldWarningIcon from "phosphor-svelte/lib/ShieldWarningIcon";

	import { Button } from "#lib/components/ui/button/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import type { ReportTarget } from "./report-request";
	import ReportSheet from "./ReportSheet.svelte";

	let {
		target,
		compact = false,
	}: {
		target: Extract<ReportTarget, { kind: "profile" | "message" }>;
		compact?: boolean;
	} = $props();
	let open = $state(false);
</script>

<Button
	data-slot="child-safety-action"
	variant={compact ? "ghost" : "outline"}
	size={compact ? "icon" : "lg"}
	class={{
		"size-11 shrink-0 text-destructive": compact,
		"mt-4 min-h-11 w-full gap-2 whitespace-normal text-destructive":
			!compact,
	}}
	aria-label={t("profile.report.childSafety.button")}
	onclick={() => (open = true)}
>
	<ShieldWarningIcon aria-hidden="true" class="size-5 shrink-0" />
	{#if !compact}{t("profile.report.childSafety.button")}{/if}
</Button>
<ReportSheet bind:open {target} initialReason="UNDERAGE" />
