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
const claims: symbol[] = [];
let ownerEpoch = $state(0);

export function claimNavOwnership(): {
	readonly id: symbol;
	readonly owns: boolean;
	release: () => void;
} {
	const id = Symbol("nav-owner");
	claims.push(id);
	ownerEpoch += 1;
	return {
		id,
		get owns() {
			return claims.at(-1) === id;
		},
		release() {
			const index = claims.lastIndexOf(id);
			if (index === -1) return;
			claims.splice(index, 1);
			ownerEpoch += 1;
		},
	};
}

/** The dock claim that currently drives native glass, if any. */
export function currentNavOwner(): symbol | null {
	void ownerEpoch;
	return claims.at(-1) ?? null;
}

/** How many dock instances currently hold a claim (diagnostics and tests). */
export function navOwnerClaims(): number {
	void ownerEpoch;
	return claims.length;
}
