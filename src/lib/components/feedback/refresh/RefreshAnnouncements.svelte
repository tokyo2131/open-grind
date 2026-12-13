<script lang="ts">
	import { refreshAnnouncer } from "./refresh-announcer.svelte";
</script>

<div role="status" aria-live="polite" aria-atomic="true" class="sr-only">
	{refreshAnnouncer.text}
</div>
