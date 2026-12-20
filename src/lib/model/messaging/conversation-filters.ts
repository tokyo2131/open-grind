import type { FilterPositionId } from "#lib/model/browse/grid/filters.ts";

export type ConversationFilterValues = {
	favorites: boolean;
	unread: boolean;
	online: boolean;
	rightNow: boolean;
	chemistry: boolean;
	distanceMetres: number | null;
	positions: FilterPositionId[];
};

export const defaultConversationFilters: ConversationFilterValues = {
	favorites: false,
	unread: false,
	online: false,
	rightNow: false,
	chemistry: false,
	distanceMetres: null,
	positions: [],
};
