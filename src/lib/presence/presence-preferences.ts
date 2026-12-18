let pending = 0;
let revision = 0;

export function presencePreferencePending(): boolean {
	return pending > 0;
}

export function presencePreferenceRevision(): number {
	return revision;
}

export function beginPresenceRevocation(): () => void {
	revision++;
	pending++;
	return () => {
		pending--;
	};
}
