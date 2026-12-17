// Register §21 "separate business logic from presentation": a .svelte file
// whose <script> runs to hundreds of lines is holding logic that belongs in a
// tested .ts module beside it. Count non-blank script lines and cap them.

export const SCRIPT_LINE_CAP = 250;
// Files already over the cap. They may shrink but not pass OVERSIZE_CEILING.
// Remove an entry once its file is back under SCRIPT_LINE_CAP; never add one.
export const OVERSIZE_CEILING = 300;
export const OVERSIZE_BASELINE = [
	"src/lib/components/feedback/AccountStatusAlert.svelte",
	"src/lib/components/feedback/DataRefreshControl.svelte",
	"src/routes/(protected)/chat/ConversationsList.svelte",
	"src/routes/(protected)/chat/[conversationId]/messages/ConversationMessages.svelte",
	"src/routes/(protected)/chat/[conversationId]/messages/message/Message.svelte",
];

export const scriptLines = (svelte: string): number =>
	[...svelte.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
		.flatMap(([, content]) => {
			if (content === undefined)
				throw new Error("Svelte script is missing its content capture");
			return content.split("\n");
		})
		.filter((l) => l.trim() !== "").length;

export const oversizeScripts = (files: { path: string; text: string }[]) =>
	files
		.filter((f) => f.path.endsWith(".svelte"))
		.map((f) => ({ path: f.path, lines: scriptLines(f.text) }))
		.filter(({ path, lines }) =>
			OVERSIZE_BASELINE.includes(path)
				? lines > OVERSIZE_CEILING
				: lines > SCRIPT_LINE_CAP,
		);
