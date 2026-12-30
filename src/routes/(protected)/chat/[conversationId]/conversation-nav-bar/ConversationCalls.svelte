<script lang="ts">
	import PhoneIcon from "phosphor-svelte/lib/PhoneIcon";
	import VideoCameraIcon from "phosphor-svelte/lib/VideoCameraIcon";
	import { onDestroy, tick } from "svelte";

	import {
		accountEpoch,
		isAccountEpochCurrent,
		registerAccountCache,
	} from "#lib/api/account-caches.ts";
	import { type CallWatch, watchCall } from "#lib/calling/call-watch.ts";
	import { connectPeerCall } from "#lib/calling/connect-peer-call.ts";
	import { callInvitation } from "#lib/calling/invitation.ts";
	import {
		endNativeCall,
		startNativeOutgoingCall,
	} from "#lib/calling/native-call.ts";
	import * as Dialog from "#lib/components/ui/dialog/index.ts";
	import { type PlainMessageKey, t } from "#lib/i18n/index.ts";
	import type { CallKind } from "#lib/calling/peer-call.ts";

	type StatusKey = Extract<
		PlainMessageKey,
		`chat.conversation.calls.status.${string}`
	>;
	type CallStatus = { key: StatusKey } | { detail: string };

	let { relay }: { relay: URL } = $props();
	const owner = accountEpoch();
	let open = $state(false);
	let kind = $state<CallKind>("voice");
	let token = $state("");
	let side = $state<"caller" | "callee">("caller");
	let status = $state<CallStatus | null>(null);
	let phase = $state<"idle" | "connecting" | "connected">("idle");
	let muted = $state(false);
	let speaker = $state(true);
	let facing = $state<"user" | "environment">("user");
	let sink: HTMLVideoElement | undefined = $state();
	let active: ReturnType<typeof connectPeerCall> | undefined;
	let local: MediaStream | undefined;
	let timer: ReturnType<typeof setInterval> | undefined;
	let generation = 0;
	const invitation = $derived(callInvitation(relay, token));

	function stop(message: CallStatus | null = null) {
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
		speaker = true;
		facing = "user";
		token = "";
		status = message;
		void endNativeCall();
	}

	function choose(next: CallKind) {
		if (!isAccountEpochCurrent(owner)) return;
		stop();
		kind = next;
		side = "caller";
		open = true;
	}

	async function start() {
		if (
			!isAccountEpochCurrent(owner) ||
			!invitation ||
			phase !== "idle" ||
			!open
		)
			return;
		if (!navigator.mediaDevices?.getUserMedia) {
			status = { key: "chat.conversation.calls.status.unavailable" };
			return;
		}
		const current = ++generation;
		const { token: roomToken, endpoint } = invitation;
		const mode = kind;
		void startNativeOutgoingCall({
			id: crypto.randomUUID(),
			handle: t("chat.conversation.calls.peer"),
			video: mode === "video",
		});
		phase = "connecting";
		status = { key: "chat.conversation.calls.status.waiting" };
		try {
			const stream = await navigator.mediaDevices.getUserMedia({
				audio: true,
				video: mode === "video" ? { facingMode: facing } : false,
			});
			if (
				generation !== current ||
				!open ||
				!isAccountEpochCurrent(owner)
			) {
				for (const track of stream.getTracks()) track.stop();
				return;
			}
			local = stream;
			// Respect Mute pressed while the permission prompt was still open.
			if (muted) applyMute();
			active = connectPeerCall({
				relay: endpoint,
				roomToken,
				side,
				kind: mode,
				local: stream,
				iceServers: [],
				onRemoteMedia: (incoming) => {
					void tick()
						.then(() => {
							if (generation !== current || !sink) return;
							sink.srcObject = incoming;
							sink.muted = !speaker;
							return sink.play();
						})
						.catch(() => {
							if (generation === current)
								status = {
									key: "chat.conversation.calls.status.play",
								};
						});
				},
				onEnd: (error) => {
					if (generation === current)
						stop(
							error?.message === undefined
								? {
										key: "chat.conversation.calls.status.ended",
									}
								: { detail: error.message },
						);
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
					stop({
						key:
							step.reason === "connectionLost"
								? "chat.conversation.calls.status.connectionLost"
								: "chat.conversation.calls.status.setupTimedOut",
					});
					return;
				}
				watch = step.watch;
				phase = watch.phase;
				if (step.kind === "connected") {
					if (
						status &&
						"key" in status &&
						status.key === "chat.conversation.calls.status.waiting"
					)
						status = {
							key: "chat.conversation.calls.status.connected",
						};
				} else if (step.kind === "reconnecting") {
					status = {
						key: "chat.conversation.calls.status.reconnecting",
					};
				} else if (step.kind === "recovered") {
					status = {
						key: "chat.conversation.calls.status.connected",
					};
				}
			}, 200);
			token = "";
		} catch (error) {
			if (generation !== current) return;
			stop({
				key:
					error instanceof DOMException &&
					error.name === "NotAllowedError"
						? mode === "voice"
							? "chat.conversation.calls.status.allowMicrophone"
							: "chat.conversation.calls.status.allowCameraAndMicrophone"
						: "chat.conversation.calls.status.startFailed",
			});
		}
	}

	function applyMute() {
		for (const track of local?.getAudioTracks() ?? [])
			track.enabled = !muted;
	}

	function toggleMute() {
		muted = !muted;
		applyMute();
	}

	function toggleSpeaker() {
		speaker = !speaker;
		if (sink) sink.muted = !speaker;
	}

	async function flipCamera() {
		if (
			kind !== "video" ||
			!local ||
			!active ||
			phase === "idle" ||
			!navigator.mediaDevices?.getUserMedia
		)
			return;
		const current = generation;
		const nextFacing = facing === "user" ? "environment" : "user";
		try {
			const stream = await navigator.mediaDevices.getUserMedia({
				audio: false,
				video: { facingMode: nextFacing },
			});
			const next = stream.getVideoTracks()[0];
			if (
				!next ||
				generation !== current ||
				!local ||
				!active ||
				!isAccountEpochCurrent(owner)
			) {
				for (const track of stream.getTracks()) track.stop();
				return;
			}
			await active.replaceVideoTrack(next);
			if (generation !== current || !local) {
				next.stop();
				return;
			}
			for (const track of local.getVideoTracks()) {
				local.removeTrack(track);
				track.stop();
			}
			local.addTrack(next);
			facing = nextFacing;
		} catch {
			if (generation === current)
				status = {
					key: "chat.conversation.calls.status.cameraSwitchFailed",
				};
		}
	}

	$effect(() => {
		if (!open) stop();
	});
	const releaseAccountWatch = registerAccountCache({
		reset: () => {
			open = false;
			stop();
		},
	});
	onDestroy(() => {
		releaseAccountWatch();
		stop();
	});
</script>

<svelte:document
	onvisibilitychange={() => {
		if (document.hidden && phase !== "idle")
			stop({ key: "chat.conversation.calls.status.backgrounded" });
	}}
/>

<div class="me-2 flex shrink-0 gap-1">
	<button
		type="button"
		aria-label={t("chat.conversation.calls.voice")}
		class="grid size-11 place-items-center rounded-full"
		onclick={() => choose("voice")}
	>
		<PhoneIcon size={21} aria-hidden="true" />
	</button>
	<button
		type="button"
		aria-label={t("chat.conversation.calls.video")}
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
				>{t(
					kind === "voice"
						? "chat.conversation.calls.voice"
						: "chat.conversation.calls.video",
				)}</Dialog.Title
			>
			<Dialog.Description
				>{t("chat.conversation.calls.description")}</Dialog.Description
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
						>{t("chat.conversation.calls.role")}
						<select
							class="min-h-11 rounded-lg border px-2"
							bind:value={side}
						>
							<option value="caller"
								>{t("chat.conversation.calls.start")}</option
							>
							<option value="callee"
								>{t("chat.conversation.calls.join")}</option
							>
						</select>
					</label>
					<label class="grid gap-1"
						>{t("chat.conversation.calls.invitationCode")}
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
						disabled={!invitation}
						>{t("chat.conversation.calls.connect")}</button
					>
				</form>
			{:else}
				<video
					bind:this={sink}
					class={[
						"w-full",
						{
							"aspect-video rounded-xl bg-black":
								kind === "video",
							"h-9": kind === "voice",
						},
					]}
					playsinline
					controls
					aria-label={t("chat.conversation.calls.media")}
					><track kind="captions" /></video
				>
				<div class="flex gap-3">
					<button
						type="button"
						class="min-h-11 rounded-lg border px-3"
						aria-pressed={muted}
						onclick={toggleMute}
						>{t(
							muted
								? "chat.conversation.calls.unmute"
								: "chat.conversation.calls.mute",
						)}</button
					>
					<button
						type="button"
						class="min-h-11 rounded-lg border px-3"
						aria-pressed={speaker}
						onclick={toggleSpeaker}
						>{t(
							speaker
								? "chat.conversation.calls.speakerOn"
								: "chat.conversation.calls.speakerOff",
						)}</button
					>
					{#if kind === "video"}
						<button
							type="button"
							class="min-h-11 rounded-lg border px-3"
							onclick={() => void flipCamera()}
							>{t("chat.conversation.calls.flipCamera")}</button
						>
					{/if}
					<button
						type="button"
						class="min-h-11 rounded-lg border border-red-600 px-3"
						onclick={() =>
							stop({
								key: "chat.conversation.calls.status.ended",
							})}>{t("chat.conversation.calls.hangUp")}</button
					>
				</div>
			{/if}
			<p class="pt-2 text-sm" role="status">
				{status === null
					? ""
					: "key" in status
						? t(status.key)
						: status.detail}
			</p>
		</Dialog.Body>
	</Dialog.Content>
</Dialog.Root>
