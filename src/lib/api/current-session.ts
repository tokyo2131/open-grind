import {
	accountEpoch,
	isAccountEpochCurrent,
} from "#lib/api/account-caches.ts";
import { callMethod } from "#lib/api/methods.ts";

let signedIn: number | null = null;
let capturedAccount: number | null = null;
let revision = 0;

export function signedInProfileIdSnapshot(): number | null {
	return capturedAccount !== null && isAccountEpochCurrent(capturedAccount)
		? signedIn
		: null;
}

export function forgetSignedInProfileId(): void {
	revision += 1;
	signedIn = null;
}

export async function signedInProfileId(): Promise<number | null> {
	const account = accountEpoch();
	const requestedAt = revision;
	const { profileId } = await callMethod("current_session");
	if (!isAccountEpochCurrent(account) || requestedAt !== revision)
		return null;
	capturedAccount = account;
	signedIn = profileId;
	return signedIn;
}
