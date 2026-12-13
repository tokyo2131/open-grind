<script lang="ts">
	import { Input } from "#lib/components/ui/input/index.ts";
	import Field from "./Field.svelte";

	let {
		label,
		error,
		hint,
		explicitInvalid,
	}: {
		label: string;
		error?: string;
		hint?: string;
		explicitInvalid?: boolean;
	} = $props();
</script>

<Field {label} {error} {hint}>
	{#snippet control({ id })}
		<Input {id} aria-invalid={explicitInvalid} />
	{/snippet}
</Field>
