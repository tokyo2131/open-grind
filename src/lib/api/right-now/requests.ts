import { fetchRest } from "#lib/api/transport.ts";
import {
	receivedRightNowRequestsSchema,
	type RightNowRequestDecision,
	rightNowRequestDecisionSchema,
	rightNowRequestIdSchema,
	sentRightNowRequestsSchema,
} from "#lib/model/right-now/requests.ts";

const base = "/v1/rightnow/requests";

export async function getReceivedRightNowRequests() {
	const response = await fetchRest(`${base}/inbox`);
	return response.jsonParsed(receivedRightNowRequestsSchema).requests;
}

export async function getSentRightNowRequests() {
	const response = await fetchRest(`${base}/outbox`);
	return response.jsonParsed(sentRightNowRequestsSchema).requests;
}

export async function sendRightNowRequest(postId: number): Promise<void> {
	const response = await fetchRest(base, {
		method: "POST",
		body: { postId: rightNowRequestIdSchema.parse(postId) },
	});
	response.assertOk();
}

export async function updateRightNowRequest({
	requestId,
	status,
}: {
	requestId: number;
	status: RightNowRequestDecision;
}): Promise<void> {
	const id = rightNowRequestIdSchema.parse(requestId);
	const response = await fetchRest(`${base}/${id}`, {
		method: "PUT",
		body: { status: rightNowRequestDecisionSchema.parse(status) },
	});
	response.assertOk();
}
