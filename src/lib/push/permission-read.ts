import { withDeadline } from "#lib/util/deadline.ts";
import { notificationPermission } from "./index";
import type { NotificationPermission } from "./types";

/** Bound the read only. Never time out or retry the system permission prompt. */
export function readIosNotificationPermission(): Promise<NotificationPermission> {
	return withDeadline({ work: notificationPermission, ms: 2_000 });
}
