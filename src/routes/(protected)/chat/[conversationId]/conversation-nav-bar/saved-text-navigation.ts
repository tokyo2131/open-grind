import { tick } from "svelte";

import {
	type ArchiveText,
	type SnapshotSource,
	verifiedSavedRows,
} from "#lib/chat/saved-chat-history.ts";
import type { MessageJump } from "../messages/jump-to-message";

// A deliberate archive jump can reach further back than a quote preview.
const SAVED_JUMP_PAGES = 10;

export function savedTextNavigation({
	jump,
	messages,
	canFocus,
}: {
	jump: MessageJump | undefined;
	messages: () => readonly SnapshotSource[];
	canFocus: () => boolean;
}) {
	let active: AbortController | null = null;
	let focusTarget: ArchiveText | null = null;
	const verified = (row: ArchiveText) =>
		verifiedSavedRows([row], messages()).length === 1;

	return {
		cancel() {
			active?.abort();
			active = null;
		},
		clear() {
			active?.abort();
			active = null;
			focusTarget = null;
		},
		async show(row: ArchiveText, allowed: () => boolean): Promise<boolean> {
			if (!jump || !allowed()) return false;
			active?.abort();
			const controller = new AbortController();
			active = controller;
			focusTarget = null;
			try {
				const found = await jump(row.messageId, {
					focus: false,
					maxPages: SAVED_JUMP_PAGES,
					signal: controller.signal,
					accept: () => allowed() && verified(row),
				});
				if (!found || controller.signal.aborted || !allowed())
					return false;
				focusTarget = row;
				return true;
			} catch {
				return false;
			} finally {
				if (active === controller) active = null;
			}
		},
		focusAfterClose(event: Event) {
			const row = focusTarget;
			if (!jump || !row || !canFocus() || !verified(row)) return;
			event.preventDefault();
			void tick().then(() => {
				requestAnimationFrame(() => {
					if (focusTarget !== row) return;
					focusTarget = null;
					void jump(row.messageId, {
						maxPages: 0,
						accept: () => canFocus() && verified(row),
					}).catch(() => {});
				});
			});
		},
	};
}
