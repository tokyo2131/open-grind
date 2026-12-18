import { deleteConversationForMe } from "#lib/api/messaging/conversations.ts";
import { applyOptimisticBatch } from "#lib/chat/optimistic-batch.ts";

export async function deleteConversationsBatch({
	ids,
	remove,
	onDeleted,
}: {
	ids: string[];
	remove: (id: string) => () => void;
	onDeleted: (id: string) => void;
}): Promise<{ confirmed: string[]; rolledBack: boolean }> {
	const confirmed = new Set<string>();
	const rolledBack = await applyOptimisticBatch({
		items: ids.map((id) => ({ id, revert: remove(id) })),
		request: async ({ id }) => {
			await deleteConversationForMe({ conversationId: id });
			confirmed.add(id);
			onDeleted(id);
		},
		rollback: ({ revert }) => revert(),
		errorLabel: "chat.conversations.errors.deleteFailed",
	});
	return { confirmed: ids.filter((id) => confirmed.has(id)), rolledBack };
}
