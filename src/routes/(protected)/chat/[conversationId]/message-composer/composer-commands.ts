import type { PlainMessageKey } from "#lib/i18n/index.ts";
import type { ComposerSheet } from "./composer-sheets-state.svelte";

export type ComposerCommand = {
	alias: string;
	sheet: ComposerSheet;
	label: PlainMessageKey;
};

const COMMANDS: readonly ComposerCommand[] = [
	{
		alias: "attach",
		sheet: "attachments",
		label: "chat.composer.commands.attachments",
	},
	{
		alias: "gif",
		sheet: "stickers",
		label: "chat.composer.commands.stickers",
	},
];

export function composerCommands(draft: string): readonly ComposerCommand[] {
	const match = /^\/([a-z]*)$/i.exec(draft);
	if (match?.[0] !== draft) return [];
	const prefix = match[1]?.toLowerCase() ?? "";
	return COMMANDS.filter(({ alias }) => alias.startsWith(prefix));
}
