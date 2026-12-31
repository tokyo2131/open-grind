export type IncomingCall = { id: string; handle: string; video: boolean };

let current = $state<IncomingCall | null>(null);

export function incomingCall(): IncomingCall | null {
	return current;
}

export function presentIncomingCall(call: IncomingCall): void {
	current = call;
}

export function clearIncomingCall(): void {
	current = null;
}
