<script lang="ts">
	let { kind }: { kind: string } = $props();
</script>
<svg viewBox="0 0 24 24" aria-hidden="true" class="settings-glyph" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">
	{#if kind === "display"}
		<rect x="3.2" y="4" width="17.6" height="16" rx="3.2"/><circle cx="12" cy="12" r="3.2"/><path d="M12 6.5v1M12 16.5v1M6.5 12h1M16.5 12h1"/>
	{:else if kind === "notifications"}
		<path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5L5 17Z"/><path d="M10 20h4"/>
	{:else if kind === "privacy"}
		<path d="M12 2.8 20 6v5.8c0 4.4-3.4 7.8-8 9.4-4.6-1.6-8-5-8-9.4V6Z"/><path d="m8.7 12 2.3 2.3 4.8-5"/>
	{:else if kind === "discreetIcon"}
		<rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="M9 12h6"/>
	{:else if kind === "security" || kind === "password" || kind === "pin"}
		<rect x="5" y="10" width="14" height="10" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><circle cx="12" cy="14.5" r=".65" fill="currentColor"/><path d="M12 15.5v1.5"/>
	{:else if kind === "updates"}
		<path d="M20 10a8 8 0 1 0-1.5 7.6M20 4v6h-6"/><path d="m12 8 0 5 3 1.5"/>
	{:else if kind === "email"}
		<rect x="3" y="5.5" width="18" height="13" rx="3"/><path d="m4.5 7.7 7.5 5.5 7.5-5.5"/>
	{:else if kind === "blocked"}
		<circle cx="12" cy="12" r="8.7"/><path d="m6 18 12-12"/>
	{:else if kind === "hidden"}
		<path d="M3 12c2.4-4.4 5.4-6.4 9-6.4 3.8 0 6.9 2.2 9 6.4-2.4 4.4-5.4 6.4-9 6.4-3.8 0-6.9-2.2-9-6.4Z"/><circle cx="12" cy="12" r="2.6"/><path d="m4 4 16 16" stroke="var(--card)" stroke-width="4"/><path d="m4 4 16 16"/>
	{:else if kind === "deleteAccount"}
		<path d="M4.5 6.5h15M9 6.5V4h6v2.5M6.5 6.5 7.3 20h9.4l.8-13.5M10 10v6M14 10v6"/>
	{:else if kind === "credits"}
		<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="7.5" r=".6" fill="currentColor"/>
	{:else if kind === "language"}
		<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18Z"/>
	{:else}
		<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/>
	{/if}
</svg>
<style>
	.settings-glyph { width: 22px; height: 22px; flex: none; }
</style>
