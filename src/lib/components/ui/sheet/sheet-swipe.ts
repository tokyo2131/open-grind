const DISMISS_PX = 80;

function nestedScroller(target: EventTarget | null, root: HTMLElement) {
	let node = target instanceof Element ? target : null;
	while (node && node !== root) {
		if (node instanceof HTMLElement) {
			const { overflowY } = getComputedStyle(node);
			if (
				(overflowY === "auto" || overflowY === "scroll") &&
				node.scrollHeight > node.clientHeight
			)
				return node;
		}
		node = node.parentElement;
	}
	return null;
}

export function attachBottomSheetSwipe(
	node: HTMLElement,
	dismiss: () => void,
): () => void {
	let startY = 0;
	let tracking = false;

	const onPointerDown = (event: PointerEvent) => {
		if (event.button !== 0) return;
		const fromHandle =
			event.target instanceof Element &&
			event.target.closest('[data-slot="sheet-grabber"]') !== null;
		const scroller = nestedScroller(event.target, node);
		if (!fromHandle && scroller && scroller.scrollTop > 0) return;
		startY = event.clientY;
		tracking = true;
	};

	const onPointerUp = (event: PointerEvent) => {
		if (!tracking) return;
		tracking = false;
		if (event.clientY - startY >= DISMISS_PX) dismiss();
	};

	const onPointerCancel = () => {
		tracking = false;
	};

	node.addEventListener("pointerdown", onPointerDown);
	node.addEventListener("pointerup", onPointerUp);
	node.addEventListener("pointercancel", onPointerCancel);
	return () => {
		node.removeEventListener("pointerdown", onPointerDown);
		node.removeEventListener("pointerup", onPointerUp);
		node.removeEventListener("pointercancel", onPointerCancel);
	};
}
