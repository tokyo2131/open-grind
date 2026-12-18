let revision = 0;
let pending = 0;

export function readReceiptPolicyRevision(): number {
	return revision;
}

export function readReceiptPreferencePending(): boolean {
	return pending > 0;
}

export function beginReadReceiptPreferenceWrite(): () => void {
	revision++;
	pending++;
	return () => {
		revision++;
		pending--;
	};
}
