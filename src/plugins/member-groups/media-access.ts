import { isReadableByGroups, type Viewer } from "./access";

/**
 * Media inherits access from the content entries that use it.
 *
 * A media file is public when it has no content usages (logos, avatars, and
 * unused uploads) or when at least one using entry is public. Otherwise the
 * viewer must be able to read at least one using entry.
 */
export type MediaDecision = "public" | "restricted" | "denied";

export interface MediaUsage {
	collection: string;
	entryId: string;
}

export interface MediaAccessDeps {
	/** Find usages for a storage key; null when the key has no media row. */
	findUsages(storageKey: string): Promise<MediaUsage[] | null>;
	/** Group slugs per entry id; entries without terms map to an empty array. */
	findGroups(usages: MediaUsage[]): Promise<Map<string, string[]>>;
}

/**
 * Pure access decision for a known media item.
 *
 * `public` may be cached for everyone, `restricted` is allowed but must stay
 * private, and `denied` must look like a missing file.
 */
export function decideMediaAccess(
	usages: MediaUsage[],
	groupsByEntry: Map<string, string[]>,
	viewer: Viewer,
): MediaDecision {
	if (usages.length === 0) return "public";

	let restricted = false;
	for (const usage of usages) {
		const groups = groupsByEntry.get(usage.entryId) ?? [];
		if (!isReadableByGroups(groups, viewer)) continue;
		if (groups.length === 0) return "public";
		restricted = true;
	}

	return restricted ? "restricted" : "denied";
}

/** Resolve usages through the injected store, then apply the access policy. */
export async function authorizeMedia(
	storageKey: string,
	viewer: Viewer,
	deps: MediaAccessDeps,
): Promise<MediaDecision> {
	const usages = await deps.findUsages(storageKey);
	if (usages === null) return "denied";
	if (usages.length === 0) return "public";

	const groupsByEntry = await deps.findGroups(usages);
	return decideMediaAccess(usages, groupsByEntry, viewer);
}
