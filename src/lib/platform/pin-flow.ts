export const PIN_LENGTH = 4;

export type PinStage =
	| { name: "choose" }
	| { name: "confirm"; first: string }
	| { name: "current" }
	| { name: "replacement" }
	| { name: "confirmReplacement"; next: string };

export type PinDraft = { stage: PinStage; entry: string; mismatch: boolean };

export type PinSubmit = "new" | "current" | "replacement";

export function pinDraft(stage: PinStage): PinDraft {
	return { stage, entry: "", mismatch: false };
}

export function deleteDigit(draft: PinDraft): PinDraft {
	return { ...draft, entry: draft.entry.slice(0, -1), mismatch: false };
}

export function rejectPin(draft: PinDraft): PinDraft {
	return { ...draft, entry: "", mismatch: true };
}

export function typeDigit(
	draft: PinDraft,
	digit: string,
): { draft: PinDraft; submit: { kind: PinSubmit; pin: string } | null } {
	if (!/^[0-9]$/.test(digit) || draft.entry.length >= PIN_LENGTH) {
		return { draft, submit: null };
	}
	const entry = draft.entry + digit;
	const next = { ...draft, entry, mismatch: false };
	if (entry.length < PIN_LENGTH) return { draft: next, submit: null };
	return finish(next);
}

function finish(draft: PinDraft): {
	draft: PinDraft;
	submit: { kind: PinSubmit; pin: string } | null;
} {
	switch (draft.stage.name) {
		case "choose":
			return {
				draft: pinDraft({ name: "confirm", first: draft.entry }),
				submit: null,
			};
		case "confirm":
			if (draft.entry !== draft.stage.first) {
				return {
					draft: { ...pinDraft({ name: "choose" }), mismatch: true },
					submit: null,
				};
			}
			return {
				draft: pinDraft({ name: "choose" }),
				submit: { kind: "new", pin: draft.entry },
			};
		case "current":
			return {
				draft: pinDraft({ name: "current" }),
				submit: { kind: "current", pin: draft.entry },
			};
		case "replacement":
			return {
				draft: pinDraft({
					name: "confirmReplacement",
					next: draft.entry,
				}),
				submit: null,
			};
		case "confirmReplacement":
			if (draft.entry !== draft.stage.next) {
				return {
					draft: {
						...pinDraft({ name: "replacement" }),
						mismatch: true,
					},
					submit: null,
				};
			}
			return {
				draft: pinDraft({ name: "replacement" }),
				submit: { kind: "replacement", pin: draft.entry },
			};
	}
}
