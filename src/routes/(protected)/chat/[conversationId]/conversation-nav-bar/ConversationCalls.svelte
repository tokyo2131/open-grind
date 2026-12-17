<script lang="ts">
	import PhoneIcon from "phosphor-svelte/lib/PhoneIcon";
	import VideoCameraIcon from "phosphor-svelte/lib/VideoCameraIcon";
	import { onDestroy, tick } from "svelte";

	import { type CallWatch, watchCall } from "#lib/calling/call-watch.ts";
	import { connectPeerCall } from "#lib/calling/connect-peer-call.ts";
	import { callInvitation } from "#lib/calling/invitation.ts";
	import type { CallKind } from "#lib/calling/peer-call.ts";
	import * as Dialog from "#lib/components/ui/dialog/index.ts";

	let { relay }: { relay: URL } = $props();
	let open = $state(false);
	let kind = $state<CallKind>("voice");
	let token = $state("");
	let side = $state<"caller" | "callee">("caller");
	let status = $state("");
	let phase = $state<"idle" | "connecting" | "connected">("idle");
	let muted = $state(false);
	let sink: HTMLVideoElement | undefined = $state();
	let active: ReturnType<typeof connectPeerCall> | undefined;
	let local: MediaStream | undefined;
	let timer: ReturnType<typeof setInterval> | undefined;
	let generation = 0;
	const invitation = $derived(callInvitation(relay, token));

	function stop(message = "") {
		generation++;
		clearInterval(timer);
		timer = undefined;
		const call = active;
		active = undefined;
		call?.hangup();
		for (const track of local?.getTracks() ?? []) track.stop();
		local = undefined;
		if (sink) sink.srcObject = null;
		phase = "idle";
		muted = false;
		token = "";
		status = message;
	}

	function choose(next: CallKind) {
		stop();
		kind = next;
		side = "caller";
		open = true;
	}

	async function start() {
		if (!invitation || phase !== "idle" || !open) return;
		if (!navigator.mediaDevices?.getUserMedia) {
			status =
				"Camera or microphone access is unavailable on this device.";
			return;
		}
		const current = ++generation;
		const { token: roomToken, endpoint } = invitation;
		const mode = kind;
		phase = "connecting";
		status = "Waiting for the other person…";
		try {
			const stream = await navigator.mediaDevices.getUserMedia({
				audio: true,
				video: mode === "video" ? { facingMode: "user" } : false,
			});
			if (generation !== current || !open) {
				for (const track of stream.getTracks()) track.stop();
				return;
			}
			local = stream;
			active = connectPeerCall({
				relay: endpoint,
				roomToken,
				side,
				kind: mode,
				local: stream,
				iceServers: [],
				onRemoteMedia: async (incoming) => {
					await tick();
					if (generation !== current || !sink) return;
					sink.srcObject = incoming;
					void sink.play().catch(() => {
						status = "Tap Play to hear the call.";
					});
				},
				onEnd: (error) => {
					if (generation === current)
						stop(error?.message ?? "Call ended.");
				},
			});
			let watch: CallWatch = {
				phase: "connecting",
				startedAt: Date.now(),
				lostAt: null,
			};
			timer = setInterval(() => {
				const step = watchCall(watch, active?.state, Date.now());
				if (step.kind === "end") {
					stop(step.message);
					return;
				}
				watch = step.watch;
				phase = watch.phase;
				if (step.kind === "connected") {
					if (status === "Waiting for the other person…")
						status = "Connected";
				} else if (step.kind === "reconnecting") {
					status = "Reconnecting…";
				} else if (step.kind === "recovered") {
					status = "Connected";
				}
			}, 200);
			token = "";
		} catch (error) {
			if (generation !== current) return;
			stop(
				error instanceof DOMException &&
					error.name === "NotAllowedError"
					? mode === "voice"
						? "Allow microphone access to make a voice call."
						: "Allow camera and microphone access to make a video call."
					: "Couldn’t start the call.",
			);
		}
	}

	function toggleMute() {
		muted = !muted;
		for (const track of local?.getAudioTracks() ?? [])
			track.enabled = !muted;
	}

	$effect(() => {
		if (!open) stop();
	});
	onDestroy(() => stop());
</script>

<svelte:document
	onvisibilitychange={() => {
		if (document.hidden && phase !== "idle")
			stop("Call ended when the app went into the background.");
	}}
/>

<div class="me-2 flex shrink-0 gap-1">
	<button
		type="button"
		aria-label="Voice call"
		class="grid size-11 place-items-center rounded-full"
		onclick={() => choose("voice")}
	>
		<PhoneIcon size={21} aria-hidden="true" />
	</button>
	<button
		type="button"
		aria-label="Video call"
		class="grid size-11 place-items-center rounded-full"
		onclick={() => choose("video")}
	>
		<VideoCameraIcon size={22} aria-hidden="true" />
	</button>
</div>

<Dialog.Root bind:open>
	<Dialog.Content>
		<Dialog.Header>
			<Dialog.Title
				>{kind === "voice" ? "Voice call" : "Video call"}</Dialog.Title
			>
			<Dialog.Description
				>Use a short-lived call invitation. Your Nightgilt sign-in is
				not shared.</Dialog.Description
			>
		</Dialog.Header>
		<Dialog.Body>
			{#if phase === "idle"}
				<form
					class="flex flex-col gap-3"
					onsubmit={(e) => {
						e.preventDefault();
						void start();
					}}
				>
					<label class="grid gap-1"
						>Role
						<select
							class="min-h-11 rounded-lg border px-2"
							bind:value={side}
						>
							<option value="caller">Start a call</option>
							<option value="callee">Join a call</option>
						</select>
					</label>
					<label class="grid gap-1"
						>Invitation code
						<input
							class="min-h-11 rounded-lg border px-2"
							type="password"
							maxlength="97"
							autocomplete="off"
							spellcheck="false"
							bind:value={token}
						/>
					</label>
					<button
						class="min-h-11 rounded-lg border px-3"
						type="submit"
						disabled={!invitation}>Connect</button
					>
				</form>
			{:else}
				<video
					bind:this={sink}
					class={kind === "video"
						? "aspect-video w-full rounded-xl bg-black"
						: "h-9 w-full"}
					playsinline
					controls
					aria-label="Call media"><track kind="captions" /></video
				>
				<div class="flex gap-3">
					<button
						type="button"
						class="min-h-11 rounded-lg border px-3"
						aria-pressed={muted}
						onclick={toggleMute}>{muted ? "Unmute" : "Mute"}</button
					>
					<button
						type="button"
						class="min-h-11 rounded-lg border border-red-600 px-3"
						onclick={() => stop("Call ended.")}>Hang up</button
					>
				</div>
			{/if}
			<p class="pt-2 text-sm" role="status">{status}</p>
		</Dialog.Body>
	</Dialog.Content>
</Dialog.Root>
