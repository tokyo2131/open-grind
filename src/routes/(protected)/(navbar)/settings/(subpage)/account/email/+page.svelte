<script lang="ts">
	import { toast } from "svelte-sonner";
	import z from "zod";

	import { showErrorToast } from "#lib/api/error-toast.ts";
	import { updateEmail } from "#lib/api/settings/account.ts";
	import Field from "#lib/components/fields/Field.svelte";
	import SaveChangesBar from "#lib/components/shared/SaveChangesBar.svelte";
	import { Input } from "#lib/components/ui/input/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import { credentialFormScope } from "../credential-form-scope.svelte";

	let email = $state("");
	let password = $state("");
	let saving = $state(false);
	function clearDraft() {
		email = "";
		password = "";
	}
	const scope = credentialFormScope(clearDraft);

	const address = $derived(email.trim());
	const dirty = $derived(email !== "" || password !== "");
	const invalidEmail = $derived(
		address !== "" && !z.email().safeParse(address).success,
	);
	const ready = $derived(
		z.email().safeParse(address).success && password !== "",
	);

	async function save() {
		const scopeAtSave = scope.capture();
		if (saving || !ready || scopeAtSave === null) return;
		saving = true;
		try {
			await updateEmail({ email: address, password });
			if (!scope.current(scopeAtSave)) return;
			clearDraft();
			toast.success(t("settings.account.emailForm.saved"));
		} catch (error) {
			if (!scope.current(scopeAtSave)) return;
			showErrorToast({
				label: t("settings.account.emailForm.errors.saveFailed"),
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
		{t("settings.account.emailForm.description")}
	</p>
	<fieldset disabled={saving || !scope.allowed()} class="contents">
		<Field
			label={t("settings.account.emailForm.newEmail")}
			error={invalidEmail
				? t("settings.account.emailForm.invalidEmail")
				: undefined}
		>
			{#snippet control({ id })}
				<Input
					{id}
					type="email"
					autocomplete="email"
					autocapitalize="off"
					spellcheck={false}
					bind:value={email}
				/>
			{/snippet}
		</Field>
		<Field label={t("settings.account.emailForm.password")}>
			{#snippet control({ id })}
				<Input
					{id}
					type="password"
					autocomplete="current-password"
					bind:value={password}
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
