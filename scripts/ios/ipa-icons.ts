export function validateTestFlightIconNames({
	primary,
	alternate,
}: {
	primary: string;
	alternate: string;
}): void {
	if (primary !== "AppIcon")
		throw new Error(
			"The signed app does not declare the original app icon",
		);
	if (alternate !== "NightIndex")
		throw new Error(
			"The signed app does not declare the optional Night Index icon",
		);
}
