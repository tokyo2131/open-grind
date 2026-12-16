import z from "zod";

import { arrayOfParsableEntries } from "#lib/model/tolerance.ts";

export const tagSchema = z.object({
	tagId: z.int().nonnegative(),
	text: z.string().min(1),
	key: z.string().min(1),
});

export type Tag = z.infer<typeof tagSchema>;

export const tagCategorySchema = z.object({
	text: z.string().min(1),
	possessiveText: z.string().min(1).nullable(),
	tags: arrayOfParsableEntries({ entries: tagSchema, label: "profile tags" }),
});

export type TagCategory = z.infer<typeof tagCategorySchema>;

export const profileTagLanguageSchema = z.object({
	language: z.string().min(1),
	categoryCollection: arrayOfParsableEntries({
		entries: tagCategorySchema,
		label: "profile tag categories",
	}),
});

export type ProfileTagLanguage = z.infer<typeof profileTagLanguageSchema>;

export const profileTagsResponseSchema = arrayOfParsableEntries({
	entries: profileTagLanguageSchema,
	label: "profile tag languages",
});

export type ProfileTagsResponse = z.infer<typeof profileTagsResponseSchema>;

export const tagsOf = (languages: ProfileTagsResponse) =>
	languages.flatMap((language) =>
		language.categoryCollection.flatMap((category) => category.tags),
	);

export function tagTextByKey(languages: ProfileTagsResponse) {
	const textByKey = new Map<string, string>();
	for (const { key, text } of tagsOf(languages)) {
		if (!textByKey.has(key)) textByKey.set(key, text);
	}
	return textByKey;
}

// Keys whose readable form is an initialism rather than a word.
const TAG_KEY_INITIALISMS = new Set(["ftm", "mtf", "bdsm", "hiv", "prep"]);

/**
 * A readable stand-in for a tag Grindr has not labelled for us yet: while
 * the tag list loads, when it can't be fetched (offline), or for a key the
 * list no longer carries. Better than showing a raw identifier such as
 * `safer_sex`.
 */
export function readableTagKey(key: string): string {
	const words = key
		.trim()
		.split(/[\s_-]+/)
		.filter(Boolean)
		.map((word) =>
			TAG_KEY_INITIALISMS.has(word.toLowerCase())
				? word.toUpperCase()
				: word.toLowerCase(),
		);
	if (words.length === 0) return key;
	const [first, ...rest] = words;
	return [first!.charAt(0).toUpperCase() + first!.slice(1), ...rest].join(" ");
}

export const tagLabel = (textByKey: ReadonlyMap<string, string>, key: string) =>
	textByKey.get(key) ?? readableTagKey(key);

const TAG_KEYS_MOVED_TO_GENDERS = ["ftm", "mtf"];

export const isTagKeyOffered = ({
	key,
	genderFilterFlag,
}: {
	key: string;
	genderFilterFlag: boolean;
}) => !genderFilterFlag || !TAG_KEYS_MOVED_TO_GENDERS.includes(key);
