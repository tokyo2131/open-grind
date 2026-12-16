const DOCK = '[data-slot="navbar-dock"]';
const GAP_PX = 12;

// Use the actual painted dock rather than a fixed nominal tab-bar height.
export function dockClearance(chip: HTMLElement): () => void {
	let frame = 0;
	let dock: HTMLElement | null = null;
	let parent: HTMLElement | null = null;
	const oldBottom = chip.style.bottom;
	const observer = typeof ResizeObserver === "undefined"
		? undefined
		: new ResizeObserver(schedule);

	function visibleDock(): HTMLElement | null {
		return [...document.querySelectorAll<HTMLElement>(DOCK)].find(
			(node) =>
				!node.closest("[data-covered], [data-leaving], [hidden]") &&
				node.getClientRects().length > 0 &&
				getComputedStyle(node).visibility !== "hidden",
		) ?? null;
	}

	function measure() {
		frame = 0;
		const nextDock = visibleDock();
		const nextParent = chip.offsetParent as HTMLElement | null;
		if (nextDock !== dock || nextParent !== parent) {
			observer?.disconnect();
			dock = nextDock;
			parent = nextParent;
			if (dock) observer?.observe(dock);
			if (parent) observer?.observe(parent);
		}
		if (!dock) {
			chip.style.bottom = oldBottom;
			return;
		}
		const parentBottom = parent
			? parent.getBoundingClientRect().bottom -
				(parseFloat(getComputedStyle(parent).borderBottomWidth) || 0)
			: window.innerHeight;
		const clearance = Math.max(
			GAP_PX,
			parentBottom - dock.getBoundingClientRect().top + GAP_PX,
		);
		chip.style.bottom = `calc(${clearance}px + var(--bar-content-gap, 0px))`;
	}

	function schedule() {
		if (!frame) frame = requestAnimationFrame(measure);
	}

	window.addEventListener("resize", schedule);
	document.addEventListener("introend", schedule, true);
	document.addEventListener("outroend", schedule, true);
	const changes = new MutationObserver(() => {
		if (!dock?.isConnected) schedule();
	});
	changes.observe(document.body, { childList: true, subtree: true });
	measure();
	return () => {
		if (frame) cancelAnimationFrame(frame);
		observer?.disconnect();
		changes.disconnect();
		window.removeEventListener("resize", schedule);
		document.removeEventListener("introend", schedule, true);
		document.removeEventListener("outroend", schedule, true);
		chip.style.bottom = oldBottom;
	};
}
