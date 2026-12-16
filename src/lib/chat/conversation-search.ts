/**
 * Inbox search. Matches a conversation by its name or its last message
 * preview, ignoring case, accents and repeated spaces, so "jose" finds
 * "José" and "ana  maria" finds "Ana María".
 */
export function foldSearchText(text: string): string {
	return text
		.normalize("NFKD")
		.replace(/\p{M}+/gu, "")
		.toLocaleLowerCase()
		.replace(/\s+/gu, " ")
		.trim();
}

export function matchesConversationSearch(
	{
		name,
		preview,
	}: { name: string; preview?: { text?: string | null } | null },
	query: string,
): boolean {
	const needle = foldSearchText(query);
	if (!needle) return true;
	if (foldSearchText(name).includes(needle)) return true;
	const text = preview?.text;
	return typeof text === "string" && foldSearchText(text).includes(needle);
}
