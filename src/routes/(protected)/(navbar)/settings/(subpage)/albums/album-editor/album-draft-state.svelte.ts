import { format } from "date-fns/format";

import {
	accountEpoch,
	isAccountEpochCurrent,
} from "#lib/api/account-caches.ts";
import { httpStatusOf } from "#lib/api/api-error.ts";
import {
	deleteAlbumContent,
	getAlbumContent,
	renameAlbum,
	reorderAlbumContent,
} from "#lib/api/messaging/albums.ts";
import { forgetAlbumSlides } from "#lib/components/album/album-lightbox.ts";
import { now } from "#lib/util/clock.ts";
import { deepEqual } from "#lib/util/deep-equal.ts";
import { moveItem } from "#lib/util/reorder.ts";
import type { AlbumContent } from "#lib/model/messaging/albums.ts";

function idsOf(content: AlbumContent[]): number[] {
	return content.map((item) => item.contentId);
}

export class StillProcessingError extends Error {}

export class AlbumDraftState {
	readonly albumId: number;

	#savedName = $state("");
	#savedOrder = $state<number[]>([]);
	#uploadsPending: () => boolean;
	#ownerActive: () => boolean;
	#account = accountEpoch();

	name = $state("");
	updatedAt = $state("");
	content: AlbumContent[] = $state([]);
	removed = $state<number[]>([]);
	saving = $state(false);

	constructor({
		albumId,
		albumName,
		updatedAt,
		content,
		uploadsPending = () => false,
		ownerActive = () => true,
	}: {
		albumId: number;
		albumName: string | null;
		updatedAt: string;
		content: AlbumContent[];
		uploadsPending?: () => boolean;
		ownerActive?: () => boolean;
	}) {
		this.albumId = albumId;
		this.updatedAt = updatedAt;
		this.#savedName = albumName ?? "";
		this.#savedOrder = idsOf(content);
		this.#uploadsPending = uploadsPending;
		this.#ownerActive = ownerActive;
		this.name = this.#savedName;
		this.content = content;
	}

	get remaining(): AlbumContent[] {
		return this.content.filter(
			(item) => !this.removed.includes(item.contentId),
		);
	}

	get dirty(): boolean {
		return (
			this.name !== this.#savedName ||
			this.removed.length > 0 ||
			!deepEqual(idsOf(this.content), this.#savedOrder)
		);
	}

	get owned(): boolean {
		return isAccountEpochCurrent(this.#account) && this.#ownerActive();
	}

	get canSave(): boolean {
		return (
			this.owned && this.dirty && !this.saving && !this.#uploadsPending()
		);
	}

	#isRemoved(contentId: number): boolean {
		return this.removed.includes(contentId);
	}

	toggleRemoved(contentId: number): void {
		this.removed = this.#isRemoved(contentId)
			? this.removed.filter((id) => id !== contentId)
			: [...this.removed, contentId];
	}

	move(positions: { from: number; to: number }): void {
		this.content = moveItem({ items: this.content, ...positions });
	}

	land(item: AlbumContent): void {
		const { contentId } = item;
		if (this.content.some((present) => present.contentId === contentId)) {
			this.removed = this.removed.filter((id) => id !== contentId);
			return;
		}
		this.content = [item, ...this.content];
		this.#savedOrder = [contentId, ...this.#savedOrder];
	}

	replace(item: AlbumContent): void {
		this.content = this.content.map((present) =>
			present.contentId === item.contentId ? item : present,
		);
	}

	forget(contentId: number): void {
		this.content = this.content.filter(
			(item) => item.contentId !== contentId,
		);
		this.#savedOrder = this.#savedOrder.filter((id) => id !== contentId);
		this.removed = this.removed.filter((id) => id !== contentId);
	}

	async #listedByServer(contentId: number): Promise<boolean> {
		const { content } = await getAlbumContent(this.albumId);
		return content.some((item) => item.contentId === contentId);
	}

	async save(): Promise<boolean> {
		if (!this.canSave) return false;
		this.saving = true;
		try {
			const { albumId } = this;
			let refusedWhileProcessing = false;
			let landed = false;
			try {
				for (const contentId of [...this.removed]) {
					if (!this.owned) return false;
					if (!this.#isRemoved(contentId)) continue;
					try {
						await deleteAlbumContent({ albumId, contentId });
					} catch (error) {
						if (!this.owned) return false;
						if (!this.#isProcessingRefusal({ error, contentId }))
							throw error;
						refusedWhileProcessing = true;
						continue;
					}
					landed = true;
					if (!this.owned) return false;
					const forgotten =
						this.#isRemoved(contentId) ||
						!(await this.#listedByServer(contentId));
					if (!this.owned) return false;
					if (forgotten) this.forget(contentId);
				}
			} finally {
				if (landed && isAccountEpochCurrent(this.#account))
					forgetAlbumSlides(albumId);
			}
			if (!this.owned) return false;
			const contentIds = idsOf(this.content);
			if (!deepEqual(contentIds, this.#savedOrder)) {
				await reorderAlbumContent({ albumId, contentIds });
				if (isAccountEpochCurrent(this.#account))
					forgetAlbumSlides(albumId);
				if (!this.owned) return false;
				const landedMeanwhile = this.#savedOrder.filter(
					(id) => !contentIds.includes(id),
				);
				const stillListed = contentIds.filter((id) =>
					this.#savedOrder.includes(id),
				);
				this.#savedOrder = [...landedMeanwhile, ...stillListed];
				landed = true;
			}
			const named = this.name;
			if (named !== this.#savedName) {
				await renameAlbum({ albumId, albumName: named || null });
				if (!this.owned) return false;
				this.#savedName = named;
				landed = true;
			}
			if (landed) this.updatedAt = format(now(), "yyyy-MM-dd'T'HH:mm:ss");
			if (refusedWhileProcessing) throw new StillProcessingError();
			return true;
		} catch (error) {
			if (!this.owned) return false;
			throw error;
		} finally {
			this.saving = false;
		}
	}

	#isProcessingRefusal({
		error,
		contentId,
	}: {
		error: unknown;
		contentId: number;
	}): boolean {
		return (
			httpStatusOf(error) === 400 &&
			this.content.some(
				(item) => item.contentId === contentId && item.processing,
			)
		);
	}
}
