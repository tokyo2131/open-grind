import {
	type JournalDetails,
	type JournalEntry,
	privateJournal,
} from "./private-journal";

type Pane =
	| "closed"
	| "loading"
	| "off"
	| "on"
	| "unavailable"
	| "updateUnconfirmed";

export class PrivateJournalState {
	pane = $state<Pane>("closed");
	rows = $state.raw<readonly JournalEntry[]>([]);
	busy = $state(false);
	#revision = 0;
	#ticket: string | null = null;

	constructor(
		private readonly visible: () => boolean,
		private readonly native = privateJournal,
	) {}

	#live(revision: number): boolean {
		return revision === this.#revision && this.visible();
	}

	close(pane: Pane = "closed"): void {
		this.#revision++;
		const ticket = this.#ticket;
		this.#ticket = null;
		this.rows = [];
		this.busy = false;
		this.pane = pane;
		if (ticket) void this.native.close(ticket).catch(() => {});
	}

	async open(): Promise<void> {
		if (!this.visible() || this.busy) return;
		this.close("loading");
		const revision = this.#revision;
		this.busy = true;
		try {
			const { ticket, enabled } = await this.native.open();
			if (!this.#live(revision)) {
				void this.native.close(ticket).catch(() => {});
				return;
			}
			this.#ticket = ticket;
			if (enabled) {
				const rows = await this.native.list(ticket);
				if (!this.#live(revision)) return;
				this.rows = rows;
			}
			this.pane = enabled ? "on" : "off";
		} catch {
			if (this.#live(revision)) this.close("unavailable");
		} finally {
			if (this.#live(revision)) this.busy = false;
		}
	}

	async #mutate<Payload>(
		pane: "on" | "off",
		work: (ticket: string) => Promise<Payload>,
		apply: (result: Payload) => void,
	): Promise<boolean> {
		const revision = this.#revision;
		const ticket = this.#ticket;
		if (!ticket || this.busy || this.pane !== pane || !this.#live(revision))
			return false;
		this.busy = true;
		try {
			const result = await work(ticket);
			if (!this.#live(revision)) return false;
			apply(result);
			return true;
		} catch {
			// The device may have finished the mutation before UI delivery
			// failed. Reopen and read again; do not repeat the change blindly.
			if (this.#live(revision)) this.close("updateUnconfirmed");
			return false;
		} finally {
			if (this.#live(revision)) this.busy = false;
		}
	}

	enable(): Promise<boolean> {
		return this.#mutate(
			"off",
			(ticket) => this.native.enable(ticket),
			() => {
				this.pane = "on";
			},
		);
	}

	add(details: JournalDetails): Promise<boolean> {
		return this.#mutate(
			"on",
			(ticket) => this.native.add(ticket, details),
			(row) => {
				this.rows = [...this.rows, row];
			},
		);
	}

	remove(id: number): Promise<boolean> {
		if (!this.rows.some((row) => row.id === id))
			return Promise.resolve(false);
		return this.#mutate(
			"on",
			(ticket) => this.native.remove(ticket, id),
			() => {
				this.rows = this.rows.filter((row) => row.id !== id);
			},
		);
	}

	erase(): Promise<boolean> {
		return this.#mutate(
			"on",
			(ticket) => this.native.erase(ticket),
			() => {
				this.close();
			},
		);
	}
}
