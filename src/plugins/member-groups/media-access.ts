import { isReadableByGroups, type Viewer } from "./access";

/**
 * Media inherits access from the published content entries that use it.
 *
 * A file is public only when some using entry is public. If it is used only in
 * restricted entries, the viewer must be able to read one of them. Unknown or
 * unused media is denied.
 */
export type MediaDecision = "public" | "restricted" | "denied";

export interface MediaAccess {
	/** Member-group slugs per content usage; null when the media key is unknown. */
	groupsForUsages(storageKey: string): Promise<string[][] | null>;
}

export function decideMediaAccess(
	groupsForUsages: string[][] | null,
	viewer: Viewer,
): MediaDecision {
	if (!groupsForUsages || groupsForUsages.length === 0) return "denied";

	let restricted = false;
	for (const groups of groupsForUsages) {
		if (!isReadableByGroups(groups, viewer)) continue;
		if (groups.length === 0) return "public";
		restricted = true;
	}

	return restricted ? "restricted" : "denied";
}

export async function authorizeMedia(
	storageKey: string,
	viewer: Viewer,
	access: MediaAccess,
): Promise<MediaDecision> {
	return decideMediaAccess(await access.groupsForUsages(storageKey), viewer);
}
