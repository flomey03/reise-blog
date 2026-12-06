import { getTermsForEntries } from "emdash";
import { withEmDashRuntime } from "emdash/middleware";
import { MEMBER_GROUP_TAXONOMY } from "./access";
import type { MediaAccessDeps, MediaUsage } from "./media-access";

/**
 * Database-backed store for the media access policy.
 *
 * Only published, non-deleted posts and pages count. The EmDash media usage
 * index tells us which entries reference a file, so the policy never has to
 * scan content itself. Keep that index current (`npx emdash media
 * repair-usage --all`) after imports or direct database writes.
 */
const MEDIA_COLLECTIONS = ["posts", "pages"] as const;

export function createMediaAccessDeps(): MediaAccessDeps {
	return {
		findUsages: findMediaUsages,
		findGroups: findEntryGroups,
	};
}

async function findMediaUsages(
	storageKey: string,
): Promise<MediaUsage[] | null> {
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
			.where("source.collection_slug", "in", [...MEDIA_COLLECTIONS])
			.where("source.content_id", "is not", null)
			.distinct()
			.execute();

		return rows.flatMap((row) =>
			row.collection_slug && row.content_id
				? [{ collection: row.collection_slug, entryId: row.content_id }]
				: [],
		);
	});
}

async function findEntryGroups(
	usages: MediaUsage[],
): Promise<Map<string, string[]>> {
	const idsByCollection = new Map<string, Set<string>>();
	for (const { collection, entryId } of usages) {
		const ids = idsByCollection.get(collection) ?? new Set<string>();
		ids.add(entryId);
		idsByCollection.set(collection, ids);
	}

	return withEmDashRuntime(async () => {
		const groupsByEntry = new Map<string, string[]>();
		await Promise.all(
			[...idsByCollection].map(async ([collection, ids]) => {
				const termsByEntry = await getTermsForEntries(
					collection,
					[...ids],
					MEMBER_GROUP_TAXONOMY,
				);
				for (const [entryId, terms] of termsByEntry) {
					groupsByEntry.set(
						entryId,
						terms.map((term) => term.slug),
					);
				}
			}),
		);
		return groupsByEntry;
	});
}
