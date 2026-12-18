import type { PlainMessageKey } from "#lib/i18n/index.ts";
import type { ComposerSheet } from "./composer-sheets-state.svelte";

type ChatAction =
	| "block"
	| "unblock"
	| "open"
	| "chat"
	| "clear"
	| "mute"
	| "pin"
	| "favourite"
	| "id";

type CommandName = ChatAction | "attach" | "gif";
export type ComposerCommand = {
	alias: CommandName;
	otherNames?: readonly string[];
	profileArgument?: "optional" | "required";
	label: PlainMessageKey;
} & (
	| { sheet: ComposerSheet; action?: never }
	| { action: ChatAction; sheet?: never }
);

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
	{
		alias: "block",
		action: "block",
		profileArgument: "optional",
		label: "chat.composer.commands.block",
	},
	{
		alias: "unblock",
		action: "unblock",
		profileArgument: "optional",
		label: "chat.composer.commands.unblock",
	},
	{
		alias: "open",
		action: "open",
		profileArgument: "optional",
		label: "chat.composer.commands.openProfile",
	},
	{
		alias: "chat",
		action: "chat",
		profileArgument: "required",
		label: "chat.composer.commands.openChat",
	},
	{ alias: "clear", action: "clear", label: "chat.composer.commands.clear" },
	{ alias: "mute", action: "mute", label: "chat.composer.commands.mute" },
	{ alias: "pin", action: "pin", label: "chat.composer.commands.pin" },
	{
		alias: "favourite",
		action: "favourite",
		otherNames: ["favorite", "fave", "star"],
		label: "chat.composer.commands.favourite",
	},
	{ alias: "id", action: "id", label: "chat.composer.commands.showId" },
];

export type ParsedComposerCommand = {
	command: ComposerCommand;
	profileId?: number;
};

function names(command: ComposerCommand): readonly string[] {
	return [command.alias, ...(command.otherNames ?? [])];
}

function profileIdFrom(text: string): number | undefined {
	const id = Number(text);
	return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

export function parseComposerCommand(
	draft: string,
): ParsedComposerCommand | "invalid" | null {
	const head = /^\/([a-z]+)(?=\s|$)/i.exec(draft);
	if (!head) return null;
	const command = COMMANDS.find((item) =>
		names(item).includes(head[1]!.toLowerCase()),
	);
	if (!command) return null;
	const full = /^\/[a-z]+(?:[ \t]+([0-9]+))?[ \t]*$/i.exec(draft);
	if (full?.[0] !== draft) return "invalid";
	const arg = full[1];
	if (arg === undefined)
		return command.profileArgument === "required" ? "invalid" : { command };
	const profileId = profileIdFrom(arg);
	return command.profileArgument && profileId !== undefined
		? { command, profileId }
		: "invalid";
}

export function composerCommands(draft: string): readonly ComposerCommand[] {
	const match = /^\/([a-z]*)(?:[ \t]+([0-9]*))?$/i.exec(draft);
	if (match?.[0] !== draft) return [];
	const prefix = match[1]?.toLowerCase() ?? "";
	return COMMANDS.filter((command) =>
		names(command).some((name) =>
			match[2] === undefined
				? name.startsWith(prefix)
				: command.profileArgument && name === prefix,
		),
	);
}
