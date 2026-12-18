<script lang="ts">
	import { toast } from "svelte-sonner";

	import { showErrorToast } from "#lib/api/error-toast.ts";
	import { updatePassword } from "#lib/api/settings/account.ts";
	import Field from "#lib/components/fields/Field.svelte";
	import SaveChangesBar from "#lib/components/shared/SaveChangesBar.svelte";
	import { Input } from "#lib/components/ui/input/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import { credentialFormScope } from "../credential-form-scope.svelte";

	let currentPassword = $state("");
	let newPassword = $state("");
	let confirmPassword = $state("");
	let saving = $state(false);
	function clearDraft() {
		currentPassword = "";
		newPassword = "";
		confirmPassword = "";
	}
	const scope = credentialFormScope(clearDraft);

	const dirty = $derived(
		currentPassword !== "" || newPassword !== "" || confirmPassword !== "",
	);
	const same = $derived(
		currentPassword !== "" &&
			newPassword !== "" &&
			newPassword === currentPassword,
	);
	const mismatch = $derived(
		confirmPassword !== "" && confirmPassword !== newPassword,
	);
	const ready = $derived(
		currentPassword !== "" &&
			newPassword !== "" &&
			confirmPassword === newPassword &&
			!same,
	);

	async function save() {
		const scopeAtSave = scope.capture();
		if (saving || !ready || scopeAtSave === null) return;
		saving = true;
		try {
			await updatePassword({ currentPassword, newPassword });
			if (!scope.current(scopeAtSave)) return;
			clearDraft();
			toast.success(t("settings.account.passwordForm.saved"));
		} catch (error) {
			if (!scope.current(scopeAtSave)) return;
			showErrorToast({
				label: t("settings.account.passwordForm.errors.saveFailed"),
				error,
			});
		} finally {
			saving = false;
		}
	}
</script>

<form
	class="flex grow flex-col gap-3"
	onsubmit={(event) => {
		event.preventDefault();
		void save();
	}}
>
	<p class="px-1 text-sm text-muted-foreground">
		{t("settings.account.passwordForm.description")}
	</p>
	<fieldset disabled={saving || !scope.allowed()} class="contents">
		<Field label={t("settings.account.passwordForm.current")}>
			{#snippet control({ id })}
				<Input
					{id}
					type="password"
					autocomplete="current-password"
					bind:value={currentPassword}
				/>
			{/snippet}
		</Field>
		<Field
			label={t("settings.account.passwordForm.new")}
			error={same ? t("settings.account.passwordForm.same") : undefined}
		>
			{#snippet control({ id })}
				<Input
					{id}
					type="password"
					autocomplete="new-password"
					bind:value={newPassword}
				/>
			{/snippet}
		</Field>
		<Field
			label={t("settings.account.passwordForm.confirm")}
			error={mismatch
				? t("settings.account.passwordForm.mismatch")
				: undefined}
		>
			{#snippet control({ id })}
				<Input
					{id}
					type="password"
					autocomplete="new-password"
					bind:value={confirmPassword}
				/>
			{/snippet}
		</Field>
	</fieldset>
	{#if dirty}
		<SaveChangesBar
			{saving}
			disabled={!ready || !scope.allowed()}
			onclick={() => void save()}
		/>
	{/if}
</form>
