<script lang="ts">
	import { t } from "#lib/i18n/index.ts";

	let { view = $bindable("chats") }: { view?: "chats" | "requests" } =
		$props();
</script>

<div
	role="tablist"
	aria-label={t("chat.conversations.tabs.a11y")}
	class="mt-2 flex gap-1"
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
	>
		{t("chat.conversations.tabs.requests")}
	</button>
</div>
