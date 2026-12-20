import type z from "zod";

const PREFIX = "nightgilt.local.";

export function readDeviceStore<T>(
	key: string,
	schema: z.ZodType<T>,
	fallback: T,
): T {
	try {
		const raw = localStorage.getItem(PREFIX + key);
		if (raw === null) return fallback;
		return schema.parse(JSON.parse(raw));
	} catch {
		return fallback;
	}
}

export function writeDeviceStore(key: string, value: unknown): void {
	localStorage.setItem(PREFIX + key, JSON.stringify(value));
}

export function clearDeviceStore(key: string): void {
	localStorage.removeItem(PREFIX + key);
}
