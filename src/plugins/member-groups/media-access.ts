import { isReadableByGroups, type Viewer } from "./access";
import { ADMIN_PANEL_MIN_ROLE } from "./roles";

/**
 * Media inherits access from the published content entries that use it.
 *
 * A file is public only when some using entry is public. If it is used only in
 * restricted entries, the viewer must be able to read one of them. Unknown or
 * unused media is denied for readers. Editors/admins manage media, so they are
 * handled by the caller (decideAccess) before this usage check.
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
	// Defensive: callers should already allow editors/admins.
	if (viewer.role >= ADMIN_PANEL_MIN_ROLE) return "public";
	if (!groupsForUsages || groupsForUsages.length === 0) return "denied";

	let restricted = false;
	for (const groups of groupsForUsages) {
		if (!isReadableByGroups(groups, viewer)) continue;
		if (groups.length === 0) return "public";
		restricted = true;
	}

	return restricted ? "restricted" : "denied";
}
