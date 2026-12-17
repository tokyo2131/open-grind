export type CameraPermission = "granted" | "denied" | "prompt" | "unknown";

/**
 * Watch the WebView's camera permission. WKWebView reports it on iOS 16+;
 * anywhere it can't be queried this reports "unknown" and callers should
 * just try. Watching (rather than querying on tap) keeps the file input's
 * click inside the user gesture.
 */
export function watchCameraPermission(
	onChange: (state: CameraPermission) => void,
): () => void {
	let stopped = false;
	let status: PermissionStatus | null = null;
	const update = () => {
		if (!stopped && status) onChange(status.state as CameraPermission);
	};
	const permissions = globalThis.navigator?.permissions;
	if (typeof permissions?.query !== "function") {
		onChange("unknown");
		return () => {};
	}
	permissions
		.query({ name: "camera" as PermissionName })
		.then((result) => {
			status = result;
			result.addEventListener("change", update);
			update();
		})
		.catch(() => {
			if (!stopped) onChange("unknown");
		});
	return () => {
		stopped = true;
		status?.removeEventListener("change", update);
	};
}
