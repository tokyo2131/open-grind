import z from "zod";

import { readDeviceStore, writeDeviceStore } from "#lib/local/device-store.ts";
import type { PrepScheme } from "./prep-tracking.ts";

export const sexualHealthCategories = [
	"dose",
	"encounter",
	"test",
	"appointment",
] as const;

const recordSchema = z.object({
	id: z.string().min(1),
	category: z.enum(sexualHealthCategories),
	occurredAtMs: z.int().nonnegative(),
	note: z.string().max(1024).default(""),
	scheme: z.enum(["daily", "on_demand"]).optional(),
	doseRole: z.enum(["daily", "loading", "plus24", "plus48"]).optional(),
});

const storeSchema = z.object({
	scheme: z.enum(["daily", "on_demand"]).default("daily"),
	records: z.array(recordSchema).max(512).default([]),
});

export type SexualHealthRecord = z.infer<typeof recordSchema>;
export type SexualHealthStore = z.infer<typeof storeSchema>;

const KEY = "sexual-health";

export function readSexualHealth(): SexualHealthStore {
	return readDeviceStore(KEY, storeSchema, { scheme: "daily", records: [] });
}

export function writeSexualHealth(store: unknown): void {
	writeDeviceStore(KEY, storeSchema.parse(store));
}

export function setPrepScheme(scheme: PrepScheme): SexualHealthStore {
	const next = { ...readSexualHealth(), scheme };
	writeSexualHealth(next);
	return next;
}

export function addSexualHealthRecord(
	record: Omit<SexualHealthRecord, "id">,
): SexualHealthStore {
	const current = readSexualHealth();
	const next = {
		...current,
		records: [
			...current.records,
			{ ...record, id: crypto.randomUUID() },
		].slice(-512),
	};
	writeSexualHealth(next);
	return next;
}

export function removeSexualHealthRecord(id: string): SexualHealthStore {
	const current = readSexualHealth();
	const next = {
		...current,
		records: current.records.filter((record) => record.id !== id),
	};
	writeSexualHealth(next);
	return next;
}

export function doseEvents(store: SexualHealthStore = readSexualHealth()) {
	return store.records
		.filter((record) => record.category === "dose")
		.map((record) => ({
			takenAt: record.occurredAtMs,
			scheme: record.scheme ?? store.scheme,
			doseRole:
				record.doseRole ??
				(store.scheme === "daily" ? "daily" : "loading"),
		}));
}
