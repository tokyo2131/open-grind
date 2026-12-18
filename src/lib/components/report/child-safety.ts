export const CHILD_SAFETY_CONTACT = "admin@opengrind.org";
export const CHILD_SAFETY_STANDARDS = "https://opengrind.org/child-safety";

// Safety reporting must always be discoverable, not only for store reviewers.
export function childSafetyReportShown(): boolean {
	return true;
}
