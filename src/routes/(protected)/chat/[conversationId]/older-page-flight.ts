/**
 * A quote jump can need the page the scroll sentinel already requested.
 * Wait for that request's original scroll-preserving commit instead of
 * fetching again or mistaking an unchanged cursor for a failed page load.
 */
export function shareOlderPage<Args extends unknown[]>(
	load: (...args: Args) => Promise<void>,
): (...args: Args) => Promise<void> {
	let pending: Promise<void> | undefined;
	return (...args) =>
		(pending ??= load(...args).finally(() => {
			pending = undefined;
		}));
}
