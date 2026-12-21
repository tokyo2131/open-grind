<script lang="ts">
	import { t } from "#lib/i18n/index.ts";
	import { RovingFocusState } from "#lib/util/roving-focus-state.svelte.ts";

	let { view = $bindable("chats") }: { view?: "chats" | "requests" } =
		$props();

	const TABS = ["chats", "requests"] as const;
	const tabs = new RovingFocusState({
		keys: () => TABS,
		orientation: "horizontal",
		wrap: "loop",
		restingKey: () => view,
	});
</script>

<div
	role="tablist"
	aria-label={t("chat.conversations.tabs.a11y")}
	class="mt-2 flex gap-1"
	{@attach tabs.container}
>
	<button
		type="button"
		role="tab"
		aria-selected={view === "chats"}
		class={[
			"min-h-11 flex-1 rounded-lg px-3 text-sm",
			{
				"bg-secondary font-medium": view === "chats",
				"text-muted-foreground": view !== "chats",
			},
		]}
		onclick={() => (view = "chats")}
		{@attach tabs.item("chats")}
	>
		{t("chat.conversations.tabs.chats")}
	</button>
	<button
		type="button"
		role="tab"
		aria-selected={view === "requests"}
		class={[
			"min-h-11 flex-1 rounded-lg px-3 text-sm",
			{
				"bg-secondary font-medium": view === "requests",
				"text-muted-foreground": view !== "requests",
			},
		]}
		onclick={() => (view = "requests")}
		{@attach tabs.item("requests")}
	>
		{t("chat.conversations.tabs.requests")}
	</button>
</div>
