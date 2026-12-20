import { goto } from "$app/navigation";
import { toast } from "svelte-sonner";

import {
	companionDisabled,
	companionRefused,
	companionUnavailable,
	companionUntrusted,
	disabledCompanionMessage,
	refusedCompanionMessage,
	untrustedCompanionMessage,
} from "#lib/api/sign-in.ts";
import { t } from "#lib/i18n/index.ts";
import type { PlainMessageKey } from "#lib/i18n/index.ts";

export type OauthProvider = "google" | "facebook" | "apple";

export const oauthProviders: Record<
	OauthProvider,
	{
		method:
			| "sign_in_with_google"
			| "sign_in_with_facebook"
			| "sign_in_with_apple";
		label: string;
		failures: Record<string, () => void>;
	}
> = {
	google: {
		method: "sign_in_with_google",
		label: "Google",
		failures: {
			[companionUnavailable]: () => void goto("/auth/sign-in/google"),
			[companionDisabled]: () => toast.error(disabledCompanionMessage()),
			[companionUntrusted]: () => {
				toast.error(untrustedCompanionMessage());
				void goto("/auth/sign-in/google?paste");
			},
			[companionRefused]: () => {
				toast.error(refusedCompanionMessage());
				void goto("/auth/sign-in/google?paste");
			},
		},
	},
	facebook: {
		method: "sign_in_with_facebook",
		label: "Facebook",
		failures: {
			"facebook-dialog-error": () =>
				toast.error(t("auth.signIn.facebook.errors.dialogError")),
			"facebook-handoff-refused": () =>
				toast.error(t("auth.signIn.facebook.errors.handoffRefused")),
			"facebook-unverified": () =>
				toast.error(t("auth.signIn.facebook.errors.unverified")),
		},
	},
	apple: {
		method: "sign_in_with_apple",
		label: "Apple",
		failures: {
			"apple-dialog-error": () =>
				toast.error(t("auth.signIn.apple.errors.dialogError")),
			"apple-unverified": () =>
				toast.error(t("auth.signIn.apple.errors.unverified")),
		},
	},
};

export const captchaGuideMessageKeys = {
	unsupportedPlatform:
		"auth.signIn.captcha.errors.credentialsOrUnsupportedPlatform",
	grindrMissing: "auth.signIn.captcha.errors.grindrMissing",
} as const satisfies Record<string, PlainMessageKey>;

export const captchaSignInMessageKeys = {
	addonDisabled: "auth.signIn.captcha.errors.addonDisabled",
	addonUntrusted: "auth.signIn.captcha.errors.addonUntrusted",
} as const satisfies Record<string, PlainMessageKey>;

export function captchaMessageKey(
	keys: Readonly<Record<string, PlainMessageKey>>,
	reason: string | undefined,
): PlainMessageKey | undefined {
	return reason !== undefined && Object.hasOwn(keys, reason)
		? keys[reason]
		: undefined;
}
