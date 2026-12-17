type ViewportSize = { width: number; height: number };

/**
 * The browser can resize the scroller before delivering ResizeObserver's
 * notification. Consume a height difference at most once, whether the
 * observer or a composer update notices it first.
 */
export function watchChatViewport(
	element: HTMLElement,
	onChange: (heightChange: number) => void,
) {
	let previous: ViewportSize | null = null;
	const readSize = (): ViewportSize => ({
		width: element.offsetWidth,
		height: element.offsetHeight,
	});
	const pending = () =>
		previous !== null &&
		(previous.width !== element.offsetWidth ||
			previous.height !== element.offsetHeight);
	const takeChange = (): number | null => {
		const changed = pending();
		const before = previous;
		previous = readSize();
		return changed && before !== null
			? previous.height - before.height
			: null;
	};
	const observer = new ResizeObserver(() => {
		const change = takeChange();
		if (change !== null) onChange(change);
	});
	observer.observe(element, { box: "border-box" });
	return { pending, takeChange, disconnect: () => observer.disconnect() };
}

export function watchChatContent(
	element: HTMLElement,
	onChange: () => void,
): () => void {
	let previous: number | null = null;
	const observer = new ResizeObserver(() => {
		const height = element.offsetHeight;
		const changed = previous !== null && height !== previous;
		previous = height;
		if (changed) onChange();
	});
	observer.observe(element, { box: "border-box" });
	return () => observer.disconnect();
}
