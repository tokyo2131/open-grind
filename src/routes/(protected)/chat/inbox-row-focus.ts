import type { RovingKey } from "#lib/util/roving-focus-state.svelte.ts";

const SOLE_ROW_CELL =
	'[data-slot="conversation-placeholder"], [data-slot="profile-item-selection-toggle"]';
const CONVERSATION_LINK = '[data-slot="profile-item-link"]';
const ROW_CELLS = 'a[href], [data-slot="conversation-actions"]';

export function inboxRowCells(row: HTMLElement): HTMLElement[] {
	const sole = row.querySelector<HTMLElement>(SOLE_ROW_CELL);
	if (sole !== null) return [sole];
	return [...row.querySelectorAll<HTMLElement>(ROW_CELLS)].filter(
		(cell) => cell.getClientRects().length > 0,
	);
}

export function inboxPrimaryCell(cells: readonly HTMLElement[]): HTMLElement {
	return cells.find((cell) => cell.matches(CONVERSATION_LINK)) ?? cells[0]!;
}

export function inboxRowFor(
	rows: HTMLElement | null,
	key: RovingKey,
): HTMLElement | null {
	return (
		rows?.querySelector<HTMLElement>(
			`[data-conversation-id="${CSS.escape(String(key))}"]`,
		) ?? null
	);
}

export function focusInboxRowLink(
	row: HTMLElement | null,
	fallback: () => void,
): void {
	const link =
		row &&
		inboxRowCells(row).find((cell) => cell.matches(CONVERSATION_LINK));
	if (link) link.focus();
	else fallback();
}
