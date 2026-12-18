import { goto } from "$app/navigation";
import { tick } from "svelte";

import {
	accountEpoch,
	isAccountEpochCurrent,
} from "#lib/api/account-caches.ts";
import { blockUser, unblockUser } from "#lib/api/browse/blocks.ts";
import { showErrorToast } from "#lib/api/error-toast.ts";
import {
	addFavoriteUser,
	removeFavoriteUser,
} from "#lib/api/users/favorites.ts";
import {
	getProfile,
	mergeProfileEditIntoCaches,
} from "#lib/api/users/profiles.ts";
import { conversationIdFor } from "#lib/chat/conversation-id.ts";
import { showBlockFailure } from "#lib/components/report/block-failure.ts";
import { t } from "#lib/i18n/index.ts";
import { leaveDeletedPages } from "#lib/util/deleted-pages.ts";
import type { ConversationsState } from "#lib/chat/conversations-state.svelte.ts";
import type { ConversationState } from "../conversation-state.svelte";
import {
	type ComposerCommand,
	composerCommands,
	parseComposerCommand,
	type ParsedComposerCommand,
} from "./composer-commands";
import type { ComposerSheet } from "./composer-sheets-state.svelte";

type CommandScope = { state: ConversationState; epoch: number; id: string };
type Confirmation =
	| { action: "clear"; scope: CommandScope }
	| { action: "block" | "unblock"; profileId: number; scope: CommandScope };

export function createComposerCommandActions({
	conversation,
	conversations,
	currentId,
	canRun,
	leaving,
	rewriteDraft,
	focusInput,
	openSheet,
}: {
	conversation: () => ConversationState;
	conversations: ConversationsState;
	currentId: () => string;
	canRun: () => boolean;
	leaving: () => boolean;
	rewriteDraft: (text: string) => void;
	focusInput: () => void;
	openSheet: (sheet: ComposerSheet) => void;
}) {
	let runningCommand = $state(false);
	let commandNotice = $state("");
	let confirmation = $state.raw<Confirmation | null>(null);
	let confirmationOpen = $state(false);
	function chooseCommand(textContent: string, command: ComposerCommand) {
		if (
			!canRun() ||
			runningCommand ||
			confirmationOpen ||
			!composerCommands(textContent).includes(command)
		)
			return;
		const parsed = parseComposerCommand(textContent);
		if (parsed === "invalid" && /\s/.test(textContent.trim())) {
			commandNotice = t("chat.composer.commands.invalid");
			return;
		}
		if (
			command.profileArgument === "required" &&
			(!parsed || parsed === "invalid")
		) {
			rewriteDraft(`/${command.alias} `);
			focusInput();
			return;
		}
		void executeCommand(
			parsed && parsed !== "invalid" && parsed.command === command
				? parsed
				: { command },
		);
	}

	function scopeIsCurrent({ state, epoch, id }: CommandScope): boolean {
		return (
			!leaving() &&
			!state.destroyed &&
			state === conversation() &&
			currentId() === id &&
			state.conversationId === id &&
			isAccountEpochCurrent(epoch)
		);
	}

	function commandUnavailable() {
		commandNotice = t("chat.composer.commands.unavailable");
	}

	async function executeCommand({
		command,
		profileId: explicitId,
	}: ParsedComposerCommand) {
		if (!canRun() || runningCommand || confirmationOpen) return;
		const state = conversation();
		const scope = { state, epoch: accountEpoch(), id: currentId() };
		if (!scopeIsCurrent(scope)) return;
		if (command.sheet !== undefined) {
			rewriteDraft("");
			focusInput();
			openSheet(command.sheet);
			return;
		}

		const action = command.action;
		const partner = state.profile?.profileId;
		const profileId = explicitId ?? partner;
		if (profileId === undefined || profileId === state.ourProfileId) {
			commandUnavailable();
			return;
		}
		const entry = conversations.entries?.find(
			({ data }) => data.conversationId === scope.id,
		);
		if ((action === "mute" || action === "pin") && !entry) {
			commandUnavailable();
			return;
		}
		rewriteDraft("");
		if (action === "block" || action === "unblock" || action === "clear") {
			confirmation =
				action === "clear"
					? { action, scope }
					: { action, scope, profileId };
			confirmationOpen = true;
			return;
		}
		runningCommand = true;
		try {
			switch (action) {
				case "id":
					commandNotice = t("chat.composer.commands.profileId", {
						id: String(profileId),
					});
					break;
				case "open":
					await goto(`/profile/${profileId}`);
					break;
				case "chat":
					await goto(
						`/chat/${conversationIdFor({ profileId, ourProfileId: state.ourProfileId })}`,
					);
					break;
				case "mute":
					if (entry)
						await conversations.setMuted({
							conversationIds: [scope.id],
							muted: !entry.data.muted,
						});
					break;
				case "pin":
					if (entry)
						await conversations.setPinned({
							conversationIds: [scope.id],
							pinned: !entry.data.pinned,
						});
					break;
				case "favourite": {
					const favourite =
						entry?.data.favorite ??
						(await getProfile(profileId)).isFavorite;
					if (!scopeIsCurrent(scope)) return;
					const update = favourite
						? removeFavoriteUser
						: addFavoriteUser;
					await update({ profileId });
					if (isAccountEpochCurrent(scope.epoch))
						mergeProfileEditIntoCaches({
							cacheProfileId: profileId,
							patch: { isFavorite: !favourite },
						});
					break;
				}
			}
		} catch (error) {
			if (scopeIsCurrent(scope))
				showErrorToast({
					label: t("chat.composer.commands.failed"),
					error,
				});
		} finally {
			runningCommand = false;
		}
	}

	function closeCommandConfirmation(open: boolean) {
		confirmationOpen = open;
		if (open) return;
		const old = confirmation;
		void tick().then(() => {
			if (confirmation !== old || confirmationOpen) return;
			confirmation = null;
			if (old && scopeIsCurrent(old.scope)) focusInput();
		});
	}

	$effect(() => {
		if (confirmation && !scopeIsCurrent(confirmation.scope))
			closeCommandConfirmation(false);
	});

	async function confirmCommand() {
		const pending = confirmation;
		confirmation = null;
		if (
			!pending ||
			!canRun() ||
			runningCommand ||
			!scopeIsCurrent(pending.scope)
		)
			return;
		const { scope, action } = pending;
		runningCommand = true;
		try {
			if (action === "clear") {
				const deleted = await conversations.deleteConversations([
					scope.id,
				]);
				if (
					isAccountEpochCurrent(scope.epoch) &&
					deleted.includes(scope.id)
				)
					leaveDeletedPages({
						pathnames: [`/chat/${scope.id}`],
						parent: "/chat",
					});
			} else if (pending.action === "block") {
				await blockUser({ profileId: pending.profileId });
				if (
					scopeIsCurrent(scope) &&
					scope.state.profile?.profileId === pending.profileId
				)
					await goto("/chat");
			} else if (pending.action === "unblock") {
				await unblockUser({ profileId: pending.profileId });
			}
		} catch (error) {
			if (!scopeIsCurrent(scope)) return;
			if (action === "block") showBlockFailure(error);
			else
				showErrorToast({
					label: t("chat.composer.commands.failed"),
					error,
				});
		} finally {
			runningCommand = false;
			if (scopeIsCurrent(scope)) focusInput();
		}
	}

	function consume(text: string): boolean {
		const parsed = parseComposerCommand(text.trimStart());
		if (parsed === "invalid")
			commandNotice = t("chat.composer.commands.invalid");
		else if (parsed) void executeCommand(parsed);
		return parsed !== null;
	}

	return {
		chooseCommand,
		consume,
		confirmCommand,
		clearNotice: () => {
			commandNotice = "";
		},
		get notice() {
			return commandNotice;
		},
		get confirmation() {
			return confirmation;
		},
		get open() {
			return confirmationOpen;
		},
		setOpen: closeCommandConfirmation,
		get busy() {
			return runningCommand || confirmationOpen;
		},
	};
}
