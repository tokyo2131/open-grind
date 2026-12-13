import { fetchRest } from "#lib/api/transport.ts";
import {
	type AccountPreferences,
	type AccountPreferencesPatch,
	accountPreferencesSchema,
	type PushSettings,
	pushSettingsSchema,
} from "#lib/model/settings/account.ts";

export async function getAccountPreferences(): Promise<AccountPreferences> {
	return await fetchRest("/v3/me/prefs/settings").then((res) =>
		res.jsonParsed(accountPreferencesSchema),
	);
}

export async function setAccountPreferences(settings: AccountPreferencesPatch) {
	await fetchRest("/v3/me/prefs/settings", {
		method: "PUT",
		body: { settings },
	}).then((res) => res.assertOk());
}

export async function getPushSettings(): Promise<PushSettings> {
	return await fetchRest("/v5/push-settings").then((res) =>
		res.jsonParsed(pushSettingsSchema),
	);
}

export async function setPushSettings(settings: PushSettings) {
	await fetchRest("/v5/push-settings", {
		method: "PUT",
		body: settings,
	}).then((res) => res.assertOk());
}

export async function registerPushToken(registration: {
	vendorProvidedIdentifier: string;
	token: string;
}) {
	await fetchRest("/v3/gcm-push-tokens", {
		method: "POST",
		body: registration,
	}).then((res) => res.assertOk());
}

export async function unregisterPushToken(token: string) {
	await fetchRest(`/v3/push-tokens/${encodeURIComponent(token)}`, {
		method: "DELETE",
	}).then((res) => res.assertOk());
}

export async function updateEmail({
	email,
	password,
}: {
	email: string;
	password: string;
}): Promise<void> {
	await fetchRest("/v3/users/email", {
		method: "POST",
		body: { email, password },
	}).then((res) => res.assertOk());
}

export async function updatePassword({
	currentPassword,
	newPassword,
}: {
	currentPassword: string;
	newPassword: string;
}): Promise<void> {
	await fetchRest("/v3/users/update-password", {
		method: "POST",
		body: { currentPassword, newPassword },
	}).then((res) => res.assertOk());
}

export async function deleteAccount(): Promise<void> {
	await fetchRest("/v3/me/profile", { method: "DELETE" }).then((res) =>
		res.assertOk(),
	);
}
