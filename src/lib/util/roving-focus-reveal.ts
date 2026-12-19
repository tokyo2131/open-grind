import type { RovingKey } from "./roving-focus-state.svelte";

const REVEAL_TIMEOUT_MS = 500;

/** A virtual row may mount asynchronously; only the latest focus intent owns it. */
export class FocusReveal {
	#pending: {
		key: RovingKey;
		settle: (item: HTMLElement | null) => void;
	} | null = null;

	cancel(): void {
		this.#pending?.settle(null);
	}

	register(key: RovingKey, item: HTMLElement): void {
		if (this.#pending?.key === key) this.#pending.settle(item);
	}

	wait(key: RovingKey, reveal: () => void): Promise<HTMLElement | null> {
		this.cancel();
		const registered = new Promise<HTMLElement | null>((resolve) => {
			const timer = setTimeout(() => settle(null), REVEAL_TIMEOUT_MS);
			const settle = (item: HTMLElement | null) => {
				clearTimeout(timer);
				if (this.#pending?.settle === settle) this.#pending = null;
				resolve(item);
			};
			this.#pending = { key, settle };
		});
		try {
			reveal();
		} catch (error) {
			this.cancel();
			throw error;
		}
		return registered;
	}
}
