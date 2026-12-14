<script lang="ts">
	let { title }: { title: string } = $props();
</script>

<div class="flex min-w-0 items-center gap-5">
	<h1 class="shrink-0 text-4xl leading-tight font-bold tracking-tight">
		{title}
	</h1>
	<svg
		aria-hidden="true"
		class="h-4 min-w-0 flex-1 text-primary"
		viewBox="0 0 160 16"
		preserveAspectRatio="none"
		fill="none"
		stroke="currentColor"
		stroke-width="2"
	>
		<path d="M0 14H94L108 2H160M104 14L118 2M114 14L128 2" />
	</svg>
</div>
