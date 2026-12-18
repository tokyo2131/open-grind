/**
 * One navigation owner at a time.
 *
 * The dock (NavBar) is mounted by two layouts: the (navbar) group and the
 * mobile chat LiveStack base. During a route change both can be alive for a
 * frame or two, and each used to drive the native glass dock on its own, which
 * is what made the dock appear to swap. Every NavBar now claims ownership on
 * mount and releases it on destroy; only the most recent claim that is still
 * mounted drives the native dock, so there is always exactly one owner.
 */
let claims = $state<symbol[]>([]);

export function claimNavOwnership(): {
	readonly owns: boolean;
	release: () => void;
} {
	const id = Symbol("nav-owner");
	claims = [...claims, id];
	return {
		get owns() {
			return claims.at(-1) === id;
		},
		release() {
			claims = claims.filter((claim) => claim !== id);
		},
	};
}

/** How many dock instances currently hold a claim (diagnostics and tests). */
export function navOwnerClaims(): number {
	return claims.length;
}
