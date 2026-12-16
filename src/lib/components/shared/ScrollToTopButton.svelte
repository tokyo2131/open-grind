<script lang="ts">
	import CaretUpIcon from "phosphor-svelte/lib/CaretUpIcon";

	import { t } from "#lib/i18n/index.ts";
	import { answerStatusBarTaps } from "#lib/platform/status-bar-tap.ts";
	import {
		glidingToTop,
		jumpThenGlideToTop,
		stopGlidingToTop,
		TOP_SLOP_PX,
	} from "#lib/util/scroll.ts";
	import { cn } from "#lib/util/utils.ts";
	import ScrollJumpButton from "./ScrollJumpButton.svelte";

	let {
		container,
		text,
		onjump,
		labeled = $bindable(false),
		inline = false,
		class: className,
	}: {
		container: HTMLElement | null;
		text?: string;
		onjump?: (jump: { keyboardFocused: boolean }) => void;
		labeled?: boolean;
		inline?: boolean;
		class?: import("svelte/elements").ClassValue;
	} = $props();

	let atTop = $state(true);
	const avoidDock = $derived(
		cn(className)
			.split(/\s+/)
			.some(
				(name) => name === "bottom-nav-clear" || name === "bottom-(--nav-clear)",
			),
	);

	function settle() {
		atTop = (container?.scrollTop ?? 0) <= TOP_SLOP_PX;
	}

	$effect(() => {
		const el = container;
		if (!el) return;

		const onScroll = () => {
			if (!glidingToTop(el)) settle();
		};

		settle();
		el.addEventListener("scroll", onScroll, { passive: true });
		el.addEventListener("scrollend", onScroll, { passive: true });
		const stopAnswering = answerStatusBarTaps({
			scroller: el,
			scrollToTop,
		});
		return () => {
			el.removeEventListener("scroll", onScroll);
			el.removeEventListener("scrollend", onScroll);
			stopAnswering?.();
			stopGlidingToTop(el);
		};
	});

	$effect.pre(() => {
		if (!atTop) labeled = text !== undefined;
	});

	function scrollToTop() {
		const el = container;
		if (!el) return;
		const keyboardFocused =
			document.activeElement?.matches(":focus-visible") ?? false;
		atTop = true;
		onjump?.({ keyboardFocused });
		jumpThenGlideToTop({ element: el });
	}
</script>

{#if !atTop}
	<ScrollJumpButton
		label={text === undefined
			? t("shell.scrollToTopButton.a11y.label")
			: t("shell.scrollToTopButton.a11y.labelWithText", { text })}
		size={labeled ? "lg" : "icon-lg"}
		class={cn(
			"w-fit",
			{
				"max-w-full": inline,
				"absolute inset-x-0 z-10 mx-auto": !inline,
			},
			className,
		)}
		{avoidDock}
		onclick={scrollToTop}
		onoutroend={() => (labeled = false)}
	>
		<CaretUpIcon />
		{#if text !== undefined}
			{text}
		{/if}
	</ScrollJumpButton>
{/if}
