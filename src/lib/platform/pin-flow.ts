/** Default PIN length; a PIN saved before 6-digit PINs existed is 4. */
export const PIN_LENGTH = 4;
/** Lengths the native lock accepts (src-tauri/src/app_lock/mod.rs PIN_LENGTHS). */
export const PIN_LENGTHS = [4, 6] as const;
export type PinLength = (typeof PIN_LENGTHS)[number];

export function pinLength(value: unknown): PinLength {
	return value === 6 ? 6 : PIN_LENGTH;
}

export type PinStage =
	| { name: "choose" }
	| { name: "confirm"; first: string }
	| { name: "current" }
	| { name: "replacement" }
	| { name: "confirmReplacement"; next: string };

export type PinDraft = {
	stage: PinStage;
	entry: string;
	mismatch: boolean;
	length: PinLength;
};

export type PinSubmit = "new" | "current" | "replacement";

export function pinDraft(
	stage: PinStage,
	length: PinLength = PIN_LENGTH,
): PinDraft {
	return { stage, entry: "", mismatch: false, length };
}

/** Same stage, new length; drops any digits typed for the old length. */
export function withLength(draft: PinDraft, length: PinLength): PinDraft {
	return draft.length === length ? draft : pinDraft(draft.stage, length);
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
	if (!/^[0-9]$/.test(digit) || draft.entry.length >= draft.length) {
		return { draft, submit: null };
	}
	const entry = draft.entry + digit;
	const next = { ...draft, entry, mismatch: false };
	if (entry.length < draft.length) return { draft: next, submit: null };
	return finish(next);
}

function finish(draft: PinDraft): {
	draft: PinDraft;
	submit: { kind: PinSubmit; pin: string } | null;
} {
	switch (draft.stage.name) {
		case "choose":
			return {
				draft: pinDraft(
					{ name: "confirm", first: draft.entry },
					draft.length,
				),
				submit: null,
			};
		case "confirm":
			if (draft.entry !== draft.stage.first) {
				return {
					draft: {
						...pinDraft({ name: "choose" }, draft.length),
						mismatch: true,
					},
					submit: null,
				};
			}
			return {
				draft: pinDraft({ name: "choose" }, draft.length),
				submit: { kind: "new", pin: draft.entry },
			};
		case "current":
			return {
				draft: pinDraft({ name: "current" }, draft.length),
				submit: { kind: "current", pin: draft.entry },
			};
		case "replacement":
			return {
				draft: pinDraft(
					{ name: "confirmReplacement", next: draft.entry },
					draft.length,
				),
				submit: null,
			};
		case "confirmReplacement":
			if (draft.entry !== draft.stage.next) {
				return {
					draft: {
						...pinDraft({ name: "replacement" }, draft.length),
						mismatch: true,
					},
					submit: null,
				};
			}
			return {
				draft: pinDraft({ name: "replacement" }, draft.length),
				submit: { kind: "replacement", pin: draft.entry },
			};
	}
}
