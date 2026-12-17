import { getContext, setContext } from "svelte";

export type FailedTextDraft = {
	conversationId: string;
	text: string;
	replyToMessageId?: string;
};

export type FailedTextEditResult = "occupied" | "restored" | "unavailable";
type FailedTextEditor = (draft: FailedTextDraft) => FailedTextEditResult;

const failedTextEditorKey = Symbol("failed-text-editor");

export function provideFailedTextEditor(edit: FailedTextEditor): void {
	setContext(failedTextEditorKey, edit);
}

export function getFailedTextEditor(): FailedTextEditor | undefined {
	return getContext(failedTextEditorKey);
}
