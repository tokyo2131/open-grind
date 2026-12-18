<script lang="ts">
	import * as AlertDialog from "#lib/components/ui/alert-dialog/index.ts";
	import { t } from "#lib/i18n/index.ts";

	let {
		open = $bindable(false),
		action,
		profileId,
		onConfirm,
	}: {
		open?: boolean;
		action: "block" | "unblock";
		profileId: number;
		onConfirm: () => void;
	} = $props();
</script>

<AlertDialog.Root bind:open>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>
				{t(
					action === "block"
						? "chat.composer.commands.blockTitle"
						: "chat.composer.commands.unblockTitle",
				)}
			</AlertDialog.Title>
			<AlertDialog.Description>
				{t(
					action === "block"
						? "chat.composer.commands.blockDescription"
						: "chat.composer.commands.unblockDescription",
					{ id: String(profileId) },
				)}
			</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel size="lg" data-autofocus>
				{t("common.actions.cancel")}
			</AlertDialog.Cancel>
			<AlertDialog.Action
				variant={action === "block" ? "destructive" : "default"}
				size="lg"
				onclick={() => {
					open = false;
					onConfirm();
				}}
			>
				{t(
					action === "block"
						? "chat.composer.commands.block"
						: "chat.composer.commands.unblock",
				)}
			</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
