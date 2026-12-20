import type { PlainMessageKey } from "#lib/i18n/index.ts";

export type SettingsSearchHit = {
	href: string;
	title: PlainMessageKey;
	keywords: string;
};

export const SETTINGS_SEARCH_INDEX: SettingsSearchHit[] = [
	{
		href: "/settings/profile",
		title: "settings.subpage.titles.profile",
		keywords: "profile photos travel plans display name",
	},
	{
		href: "/settings/albums",
		title: "settings.subpage.titles.albums",
		keywords: "albums private photos",
	},
	{
		href: "/settings/account",
		title: "settings.subpage.titles.account",
		keywords: "account email password privacy blocked hidden",
	},
	{
		href: "/settings/account/email",
		title: "settings.account.email",
		keywords: "email address",
	},
	{
		href: "/settings/account/password",
		title: "settings.account.password",
		keywords: "password",
	},
	{
		href: "/settings/account/privacy",
		title: "settings.subpage.titles.privacy",
		keywords: "incognito hide online views receipts",
	},
	{
		href: "/settings/account/blocked",
		title: "settings.subpage.titles.blocked",
		keywords: "blocked",
	},
	{
		href: "/settings/account/hidden",
		title: "settings.subpage.titles.hidden",
		keywords: "hidden",
	},
	{
		href: "/settings/app",
		title: "settings.subpage.titles.app",
		keywords: "app language notifications display pin security",
	},
	{
		href: "/settings/app/language",
		title: "settings.subpage.titles.language",
		keywords: "language locale",
	},
	{
		href: "/settings/app/notifications",
		title: "settings.subpage.titles.notifications",
		keywords: "push fast mode relay",
	},
	{
		href: "/settings/app/pin",
		title: "settings.app.pin.title",
		keywords: "pin lock biometrics",
	},
	{
		href: "/settings/app/discreet-icon",
		title: "settings.app.discreetAppIcon.title",
		keywords: "icon disguise",
	},
	{
		href: "/settings/app/display",
		title: "settings.app.sections.display",
		keywords: "display blur photos units haptics",
	},
	{
		href: "/settings/app/sexual-health",
		title: "settings.app.sexualHealth.title",
		keywords: "prep dose sti test appointment sexual health",
	},
	{
		href: "/settings/app/automation",
		title: "settings.app.automation.title",
		keywords: "automation rules block mute tap keywords",
	},
	{
		href: "/settings/app/backup",
		title: "settings.app.backup.title",
		keywords: "backup zip export import restore",
	},
	{
		href: "/settings/app/media-library",
		title: "settings.app.mediaLibrary.title",
		keywords: "media library storage cache",
	},
];

export function searchSettings(
	query: string,
	index: readonly SettingsSearchHit[] = SETTINGS_SEARCH_INDEX,
): SettingsSearchHit[] {
	const needle = query.trim().toLocaleLowerCase();
	if (!needle) return [];
	return index.filter(
		(hit) =>
			hit.keywords.includes(needle) ||
			hit.href.toLocaleLowerCase().includes(needle),
	);
}
