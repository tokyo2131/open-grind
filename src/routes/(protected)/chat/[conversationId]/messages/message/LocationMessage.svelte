<script lang="ts">
	import { currentPlatform } from "#lib/platform/os.ts";
	import type { LocationMessage } from "#lib/model/messaging/messages.ts";
	import LocationMapLink from "./LocationMapLink.svelte";
	import MessageBubble from "./MessageBubble.svelte";

	let { message }: { message: LocationMessage["body"] } = $props();

	const mapUrl = $derived.by(() => {
		switch (currentPlatform()) {
			case "android":
				return `geo:${message.lat},${message.lon}?q=${message.lat},${message.lon}`;
			case "ios":
				return `https://maps.apple.com/?ll=${message.lat},${message.lon}&q=${message.lat},${message.lon}`;
			case "linux":
			case "macos":
			case "windows":
				return `https://www.openstreetmap.org/?mlat=${message.lat}&mlon=${message.lon}#map=16/${message.lat}/${message.lon}`;
		}
	});
</script>

<MessageBubble tone="sent">
	<!-- A delayed tap and its preview errors belong to the point that was seen. -->
	{#key mapUrl}
		<LocationMapLink {message} {mapUrl} />
	{/key}
</MessageBubble>
