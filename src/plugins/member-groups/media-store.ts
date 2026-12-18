import { getTermsForEntries } from "emdash";
import { withEmDashRuntime } from "emdash/middleware";
import { MEMBER_GROUP_TAXONOMY } from "./access";
import type { MediaAccess } from "./media-access";

/** Loads member-group slugs for every published content entry using a file. */
export function createMediaAccess(): MediaAccess {
	return {
		groupsForUsages(storageKey) {
			return withEmDashRuntime(async ({ db }) => {
				const media = await db
					.selectFrom("media")
					.select("id")
					.where("storage_key", "=", storageKey)
					.executeTakeFirst();
				if (!media) return null;

				const rows = await db
					.selectFrom("_emdash_media_usage as usage")
					.innerJoin("_emdash_media_usage_sources as source", (join) =>
						join
							.onRef("usage.source_key", "=", "source.source_key")
							.onRef("usage.generation", "=", "source.current_generation"),
					)
					.select(["source.collection_slug", "source.content_id"])
					.where("usage.media_id", "=", media.id)
					.where("source.source_type", "=", "content")
					.where("source.content_status", "=", "published")
					.where("source.content_deleted_at", "is", null)
					.where("source.content_id", "is not", null)
					.distinct()
					.execute();

				const idsByCollection = new Map<string, string[]>();
				for (const row of rows) {
					if (!row.collection_slug || !row.content_id) continue;
					const ids = idsByCollection.get(row.collection_slug) ?? [];
					ids.push(row.content_id);
					idsByCollection.set(row.collection_slug, ids);
				}

				const groups: string[][] = [];
				for (const [collection, ids] of idsByCollection) {
					const termsByEntry = await getTermsForEntries(
						collection,
						ids,
						MEMBER_GROUP_TAXONOMY,
					);
					for (const id of ids) {
						groups.push((termsByEntry.get(id) ?? []).map((term) => term.slug));
					}
				}
				return groups;
			});
		},
	};
}
