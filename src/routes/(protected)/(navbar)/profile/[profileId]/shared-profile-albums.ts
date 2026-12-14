import z from "zod";

const albumShare = z.object({
	type: z.enum(["Album", "ExpiringAlbum", "ExpiringAlbumV2"]),
	conversationId: z.string(),
	senderId: z.number(),
	timestamp: z.number(),
	unsent: z.boolean(),
	body: z.object({
		albumId: z.int().nonnegative(),
		ownerProfileId: z.number().nullable(),
		isViewable: z.boolean(),
		expiresAt: z.number().nullable(),
		expirationType: z.unknown(),
		viewableUntil: z.number().nullish(),
		hasPhoto: z.boolean(),
		hasVideo: z.boolean(),
	}),
});

export function sharedProfileAlbums(
	messages: readonly unknown[],
	{
		conversationId,
		profileId,
	}: { conversationId: string; profileId: number },
) {
	const shares = messages
		.flatMap((message) => {
			const parsed = albumShare.safeParse(message);
			if (!parsed.success) return [];
			const share = parsed.data;
			return share.conversationId === conversationId &&
				share.senderId === profileId &&
				share.body.ownerProfileId === profileId
				? [share]
				: [];
		})
		.toSorted((a, b) => b.timestamp - a.timestamp);

	const seen = new Set<number>();
	return shares.flatMap(({ body, type, unsent }) => {
		if (seen.has(body.albumId)) return [];
		seen.add(body.albumId);
		if (
			type !== "Album" ||
			unsent ||
			!body.isViewable ||
			body.expiresAt !== null ||
			(body.viewableUntil !== null && body.viewableUntil !== undefined) ||
			(body.expirationType !== undefined &&
				body.expirationType !== "INDEFINITE")
		)
			return [];
		return [
			{
				id: body.albumId,
				hasPhoto: body.hasPhoto,
				hasVideo: body.hasVideo,
			},
		];
	});
}
