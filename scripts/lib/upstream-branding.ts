// Register §21 "eliminate unnecessary upstream presentation dependencies": the
// English catalog still names Open Grind in places. Some are accurate (the
// separately installed Open Grind add-on apps, links to the upstream project),
// some are sign-in text Nightgilt does not edit, and the rest should say
// Nightgilt. docs/audit/upstream-presentation.md sorts them. The cap only falls.
export const OPEN_GRIND_MENTION = /open grind/gi;
export const EN_OPEN_GRIND_CAP = 183;

export const countMentions = (catalogs: string[]) =>
	catalogs.reduce(
		(n, text) => n + (text.match(OPEN_GRIND_MENTION)?.length ?? 0),
		0,
	);
