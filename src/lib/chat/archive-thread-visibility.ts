import type { z } from "zod";

import type { hiddenInboxSchema } from "#lib/model/messaging/hidden-inbox.ts";

export function mayShowSavedThread(
	hidden: z.infer<typeof hiddenInboxSchema>,
	ourProfileId: number,
	conversationId: string,
): boolean {
	return (
		hidden?.profileId !== ourProfileId ||
		!hidden.entries.some(({ id }) => id === conversationId)
	);
}
