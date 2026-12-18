import z from "zod";

export const rightNowRequestIdSchema = z.int().positive();
export const rightNowRequestDecisionSchema = z.enum(["ACCEPTED", "REJECTED"]);

const fields = {
	postId: rightNowRequestIdSchema,
	status: z.enum(["PENDING", "ACCEPTED", "REJECTED"]),
	createdAt: z.int().nonnegative(),
	updatedAt: z.int().nonnegative(),
};

const received = z.object({
	...fields,
	id: rightNowRequestIdSchema,
	profileId: rightNowRequestIdSchema,
	displayName: z.string().nullable(),
});

const sent = z.object({
	...fields,
	recipientProfileId: rightNowRequestIdSchema.nullable(),
});

export const receivedRightNowRequestsSchema = z.object({
	requests: z.array(received),
});

export const sentRightNowRequestsSchema = z.object({ requests: z.array(sent) });

export type ReceivedRightNowRequest = z.infer<typeof received>;
export type RightNowRequestDecision = z.infer<
	typeof rightNowRequestDecisionSchema
>;
