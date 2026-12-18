export type AppearanceDockStatus =
	| "nativeGlassActive"
	| "nativeGlassFallback"
	| "nativeGlassHidden";

export function observeAppearanceDock(
	announce: (status: AppearanceDockStatus) => void,
): () => void {
	function readDock() {
		const docks = document.querySelectorAll<HTMLElement>(
			'[data-slot="navbar"] .reference-tabs',
		);
		const visibleDock = Array.from(docks).find((dock) => {
			const rect = dock.getBoundingClientRect();
			return (
				rect.width > 0 &&
				rect.height > 0 &&
				dock.contains(
					document.elementFromPoint(
						rect.x + rect.width / 2,
						rect.y + rect.height / 2,
					),
				)
			);
		});
		announce(
			!visibleDock
				? "nativeGlassHidden"
				: visibleDock.hasAttribute("data-native-painted")
					? "nativeGlassActive"
					: "nativeGlassFallback",
		);
	}
	readDock();
	const observer = new MutationObserver(readDock);
	observer.observe(document.body, {
		subtree: true,
		childList: true,
		attributes: true,
		attributeFilter: ["data-native-painted", "hidden", "inert"],
	});
	return () => observer.disconnect();
}
