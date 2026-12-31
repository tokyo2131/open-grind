<script lang="ts">
	import emblaCarouselSvelte from "embla-carousel-svelte";
	import type { EmblaCarouselType, EmblaOptionsType } from "embla-carousel";
	import type { HTMLAttributes } from "svelte/elements";

	import { formatInteger } from "#lib/i18n/format.ts";
	import {
		cn,
		type WithElementRef,
		type WithoutChildren,
	} from "#lib/util/utils.ts";

	let {
		ref = $bindable(null),
		value = $bindable(0),
		min = 0,
		max = 23,
		loop = false,
		unit,
		valueText,
		disabled = false,
		class: className,
		...restProps
	}: WithoutChildren<
		WithElementRef<
			HTMLAttributes<HTMLDivElement> & {
				value?: number;
				min?: number;
				max?: number;
				loop?: boolean;
				unit?: string;
				valueText?: (value: number) => string;
				disabled?: boolean;
			}
		>
	> = $props();

	const WHEEL_ITEM_SIZE = 32;
	const WHEEL_ITEMS_IN_VIEW = 4;
	const PAGE_STEP = 10;

	const items = $derived(
		Array.from({ length: Math.max(0, max - min + 1) }, (_, i) => min + i),
	);
	const slideCount = $derived(items.length);

	const clampIndex = (i: number) =>
		Number.isFinite(i) ? Math.max(0, Math.min(slideCount - 1, i)) : 0;

	let emblaApi = $state<EmblaCarouselType>();

	const options: EmblaOptionsType = $derived({
		loop,
		align: "center",
		axis: "y",
		dragFree: true,
		containScroll: false,
		watchSlides: false,
		watchResize: false,
		active: !disabled,
		startIndex: clampIndex(value - min),
	});

	function fadeSlides(api: EmblaCarouselType) {
		const selected = api.selectedScrollSnap();
		api.slideNodes().forEach((slide, index) => {
			const distance = Math.abs(index - selected);
			slide.style.opacity = distance <= WHEEL_ITEMS_IN_VIEW ? "1" : "0";
			slide.style.pointerEvents =
				distance <= WHEEL_ITEMS_IN_VIEW ? "" : "none";
		});
	}

	function placeTrack(api: EmblaCarouselType) {
		const span = Math.max(slideCount - 1, 1);
		const offset = api.scrollProgress() * span * WHEEL_ITEM_SIZE;
		api.containerNode().style.transform = `translateY(${-offset}px)`;
		fadeSlides(api);
	}

	function inactivateEmblaTransform(api: EmblaCarouselType) {
		const { translate, slideLooper } = api.internalEngine();
		translate.clear();
		translate.toggleActive(false);
		slideLooper.loopPoints.forEach((point) => {
			point.translate.clear();
			point.translate.toggleActive(false);
		});
	}

	function onInit(event: CustomEvent<EmblaCarouselType>) {
		const api = event.detail;
		emblaApi = api;

		api.on("pointerUp", () => {
			const { scrollTo, target, location } = api.internalEngine();
			const displacement = target.get() - location.get();
			const factor =
				Math.abs(displacement) < WHEEL_ITEM_SIZE / 2.5 ? 10 : 0.1;
			scrollTo.distance(displacement * factor, true);
		});

		api.on("scroll", () => placeTrack(api));

		api.on("select", () => {
			value = min + api.selectedScrollSnap();
			placeTrack(api);
		});

		api.on("reInit", () => {
			inactivateEmblaTransform(api);
			placeTrack(api);
		});

		inactivateEmblaTransform(api);
		placeTrack(api);
	}

	function steppedValue(step: number) {
		const next = value + step;
		if (loop) {
			return (
				min + ((((next - min) % slideCount) + slideCount) % slideCount)
			);
		}
		return Math.max(min, Math.min(max, next));
	}

	function valueForKey(key: string) {
		switch (key) {
			case "ArrowUp":
			case "ArrowRight":
				return steppedValue(1);
			case "ArrowDown":
			case "ArrowLeft":
				return steppedValue(-1);
			case "PageUp":
				return steppedValue(PAGE_STEP);
			case "PageDown":
				return steppedValue(-PAGE_STEP);
			case "Home":
				return min;
			case "End":
				return max;
			default:
				return null;
		}
	}

	function onkeydown(event: KeyboardEvent) {
		if (disabled || event.altKey || event.ctrlKey || event.metaKey) return;
		const next = valueForKey(event.key);
		if (next === null) return;
		event.preventDefault();
		value = next;
	}

	function onclick(event: MouseEvent) {
		if (disabled || !(event.target instanceof Element)) return;
		const tapped = event.target.closest<HTMLElement>("[data-wheel-value]");
		if (tapped !== null) value = Number(tapped.dataset.wheelValue);
	}

	$effect(() => {
		if (!emblaApi) return;
		const target = clampIndex(value - min);
		if (emblaApi.selectedScrollSnap() !== target) emblaApi.scrollTo(target);
	});
</script>

<div
	bind:this={ref}
	data-slot="wheel-picker"
	role="slider"
	tabindex={disabled ? -1 : 0}
	aria-orientation="vertical"
	aria-valuenow={value}
	aria-valuemin={min}
	aria-valuemax={max}
	aria-valuetext={valueText?.(value) ??
		(unit ? `${formatInteger(value)} ${unit}` : undefined)}
	aria-disabled={disabled}
	{onkeydown}
	{onclick}
	class={cn(
		"relative mx-auto flex h-44 w-full touch-pan-x items-center justify-center overflow-hidden rounded-xl select-none",
		disabled && "pointer-events-none opacity-50",
		className,
	)}
	{...restProps}
>
	<div
		class="h-full w-full touch-pan-x overflow-hidden overscroll-contain [-webkit-tap-highlight-color:transparent]"
		tabindex="-1"
		use:emblaCarouselSvelte={{ options, plugins: [] }}
		onemblaInit={onInit}
	>
		<div class="flex w-full flex-col py-[4.5rem]">
			{#each items as item (item)}
				<div
					data-wheel-value={item}
					class="flex h-8 w-full shrink-0 items-center justify-center text-center text-lg font-medium tabular-nums"
				>
					{formatInteger(item)}
				</div>
			{/each}
		</div>
	</div>

	<div
		class="pointer-events-none absolute inset-x-0 top-0 z-10 h-[calc(50%-1rem)] border-b border-border bg-linear-to-t from-background/65 to-background"
	></div>
	<div
		class="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[calc(50%-1rem)] border-t border-border bg-linear-to-b from-background/65 to-background"
	></div>

	{#if unit}
		<span
			class="pointer-events-none absolute top-1/2 left-1/2 z-10 translate-x-8 -translate-y-1/2 text-lg font-semibold text-muted-foreground"
		>
			{unit}
		</span>
	{/if}
</div>
