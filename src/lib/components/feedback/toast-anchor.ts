const TOAST_HOST = '[data-slot="toast-host"]';
const BOTTOM_TOASTER = '[data-sonner-toaster][data-y-position="bottom"]';
const TOAST = "[data-sonner-toast]";

function release(toaster: HTMLElement | null) {
	toaster?.removeAttribute("data-sheet-anchored");
	toaster?.style.removeProperty("--sheet-anchor");
	toaster?.style.removeProperty("--toast-stack-height");
}

function stackHeight(toaster: HTMLElement): number {
	let height = 0;
	for (const toast of toaster.querySelectorAll<HTMLElement>(TOAST)) {
		const offset = Number.parseFloat(
			toast.style.getPropertyValue("--offset"),
		);
		height = Math.max(height, (offset || 0) + toast.offsetHeight);
	}
	return height;
}

type ReadEdge = () => number | null;

const hosts = new WeakMap<HTMLElement, (edge: ReadEdge) => () => void>();

function followHost(host: HTMLElement): (edge: ReadEdge) => () => void {
	const edges = new Set<{ read: ReadEdge }>();
	let toaster: HTMLElement | null = null;
	let written = { anchor: "", stack: "" };
	let frame: number | undefined;

	const follow = () => {
		frame = undefined;
		const current = host.querySelector<HTMLElement>(BOTTOM_TOASTER);
		if (current !== toaster) {
			release(toaster);
			toaster = current;
			written = { anchor: "", stack: "" };
		}
		if (toaster === null) return;

		// More than one sheet can own a live lease (including during a
		// transition). Position above all visible edges, independently of
		// registration order; releasing one must not clear another.
		let top: number | null = null;
		for (const { read } of edges) {
			const edge = read();
			if (edge !== null && Number.isFinite(edge))
				top = top === null ? edge : Math.min(top, edge);
		}
		if (top === null) {
			release(toaster);
			written = { anchor: "", stack: "" };
		} else {
			const anchor = `${Math.round(innerHeight - top)}px`;
			const stack = `${Math.ceil(stackHeight(toaster))}px`;
			if (anchor !== written.anchor)
				toaster.style.setProperty("--sheet-anchor", anchor);
			if (stack !== written.stack)
				toaster.style.setProperty("--toast-stack-height", stack);
			written = { anchor, stack };
			toaster.setAttribute("data-sheet-anchored", "");
		}
		frame = requestAnimationFrame(follow);
	};

	function update() {
		if (frame !== undefined) cancelAnimationFrame(frame);
		follow();
	}

	const observer = new MutationObserver(() => {
		if (frame === undefined && edges.size > 0) follow();
	});
	observer.observe(host, { childList: true, subtree: true });
	return (read) => {
		const entry = { read };
		edges.add(entry);
		update();
		return () => {
			if (!edges.delete(entry)) return;
			if (edges.size > 0) {
				update();
				return;
			}
			observer.disconnect();
			if (frame !== undefined) cancelAnimationFrame(frame);
			release(toaster);
			hosts.delete(host);
		};
	};
}

export function anchorToastsAbove(edge: ReadEdge): () => void {
	const host = document.querySelector<HTMLElement>(TOAST_HOST);
	if (host === null) return () => {};
	let attach = hosts.get(host);
	if (!attach) {
		attach = followHost(host);
		hosts.set(host, attach);
	}
	return attach(edge);
}
