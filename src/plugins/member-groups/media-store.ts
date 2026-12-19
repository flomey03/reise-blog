import { getTermsForEntries } from "emdash";
import { withEmDashRuntime } from "emdash/middleware";
import { MEMBER_GROUP_TAXONOMY } from "./access";
import type { MediaAccess } from "./media-access";

const PUBLIC_SETTING_OPTIONS = ["site:logo", "site:favicon", "site:seo"] as const;

interface OptionRow {
	name: string;
	value: string;
}

interface MediaReference {
	mediaId: string;
}

function isMediaReference(value: unknown): value is MediaReference {
	return (
		value !== null &&
		typeof value === "object" &&
		!Array.isArray(value) &&
		typeof (value as { mediaId?: unknown }).mediaId === "string"
	);
}

/**
 * Media rendered outside content entries: site logo, favicon, default OG image,
 * and byline avatars. They are public because the pages showing them are.
 */
export function publicMediaIds(
	options: readonly OptionRow[],
	bylineAvatarIds: readonly (string | null)[],
): Set<string> {
	const ids = new Set<string>();
	for (const row of options) {
		let parsed: unknown;
		try {
			parsed = JSON.parse(row.value);
		} catch {
			continue;
		}
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
		const value = parsed as Record<string, unknown>;
		const reference =
			row.name === "site:seo" ? value.defaultOgImage : value;
		if (isMediaReference(reference)) ids.add(reference.mediaId);
	}
	for (const id of bylineAvatarIds) {
		if (id) ids.add(id);
	}
	return ids;
}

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

				// These files are shown on public pages even though the media usage
				// index only tracks content entries. Treat them as a public usage.
				const [optionRows, bylineRows] = await Promise.all([
					db
						.selectFrom("options")
						.select(["name", "value"])
						.where("name", "in", [...PUBLIC_SETTING_OPTIONS])
						.execute(),
					db
						.selectFrom("_emdash_bylines")
						.select("avatar_media_id")
						.where("avatar_media_id", "=", media.id)
						.execute(),
				]);
				if (
					publicMediaIds(
						optionRows,
						bylineRows.map((row) => row.avatar_media_id),
					).has(media.id)
				) {
					return [[]];
				}

				const groups: string[][] = [];

				// Preferred: indexed media usage (fast, exact).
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

				// Fallback: if the usage index is not populated (e.g. fresh/dev DB or stale
				// index), resolve usage from published content fields directly. This keeps
				// public post images visible and still inherits member-group restrictions.
				if (groups.length === 0) {
					const d = db as any;

					const featured = (await d
						.selectFrom("ec_posts")
						.select("id")
						.where("status", "=", "published")
						.where("deleted_at", "is", null)
						.where((eb: any) =>
							eb.or([
								eb("featured_image", "like", `%"id":"${media.id}"%`),
								eb("featured_image", "like", `%"storageKey":"${storageKey}"%`),
								eb("content", "like", `%"id":"${media.id}"%`),
								eb("content", "like", `%"storageKey":"${storageKey}"%`),
							]),
						)
						.execute()) as Array<{ id: string }>;
					if (featured.length > 0) {
						const ids = featured.map((row) => row.id);
						const termsByEntry = await getTermsForEntries("posts", ids, MEMBER_GROUP_TAXONOMY);
						for (const id of ids) {
							groups.push((termsByEntry.get(id) ?? []).map((term) => term.slug));
						}
					}

					// Pages can also embed images in portable text content.
					const pages = (await d
						.selectFrom("ec_pages")
						.select("id")
						.where("status", "=", "published")
						.where("deleted_at", "is", null)
						.where((eb: any) =>
							eb.or([
								eb("content", "like", `%"id":"${media.id}"%`),
								eb("content", "like", `%"storageKey":"${storageKey}"%`),
							]),
						)
						.execute()) as Array<{ id: string }>;
					if (pages.length > 0) {
						const ids = pages.map((row) => row.id);
						const termsByEntry = await getTermsForEntries("pages", ids, MEMBER_GROUP_TAXONOMY);
						for (const id of ids) {
							groups.push((termsByEntry.get(id) ?? []).map((term) => term.slug));
						}
					}
				}

				return groups;
			});
		},
	};
}
