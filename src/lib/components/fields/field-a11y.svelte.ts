import { getContext, setContext } from "svelte";

const FIELD_A11Y = Symbol("FIELD_A11Y");

export type FieldA11y = {
	readonly invalid: boolean;
	readonly describedBy: string | undefined;
};

export function setFieldA11y(a11y: FieldA11y): void {
	setContext(FIELD_A11Y, a11y);
}

export function getFieldA11y(): FieldA11y | undefined {
	return getContext<FieldA11y>(FIELD_A11Y);
}

export function describedByIds(
	explicit: string | undefined | null,
	fromField: string | undefined,
): string | undefined {
	if (explicit && fromField && explicit !== fromField) {
		return `${explicit} ${fromField}`;
	}
	return explicit ?? fromField;
}
