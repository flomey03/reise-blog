import { ADMIN_PANEL_MIN_ROLE } from "./roles";
import { decideMediaAccess, type MediaAccess } from "./media-access";
import { findMediaRequest } from "./media-url";
import type { Viewer } from "./access";

export type AccessDecision =
	| { kind: "allow" }
	| { kind: "allow-private" }
	| { kind: "not-found" }
	| { kind: "forbidden" };

const ADMIN_PREFIX = "/_emdash/admin";
const API_PREFIX = "/_emdash/api/";
const MEDIA_FILE_PREFIX = "/_emdash/api/media/file/";
const READER_API_PREFIXES = [MEDIA_FILE_PREFIX, "/_emdash/api/comments/"];

function isReaderApi(pathname: string): boolean {
	return READER_API_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

/**
 * Central access decision for middleware. Returns `null` when the middleware
 * should fall through (the route/EmDash/content page decides).
 *
 * - Media (file route + /_image) inherits access from the published entries
 *   that use it. Public media is open; restricted media is readable but must be
 *   served as private-cache. Unknown/forbidden media is 404 (no existence leak).
 *   Editors/admins (> subscriber) may read any media, including unreferenced or
 *   draft-only files, so the admin media library works.
 * - CMS API: signed-in readers below editor are forbidden, except reader APIs
 *   (comments; media is handled above).
 * - Admin shell: signed-in users below editor are forbidden.
 *
 * Login redirects are intentionally not handled here: content pages decide them
 * based on the entry's member groups.
 */
export async function decideAccess(input: {
	url: URL;
	signedIn: boolean;
	viewer: Viewer;
	media: MediaAccess;
}): Promise<AccessDecision | null> {
	const { pathname } = input.url;

	const mediaRequest = findMediaRequest(input.url);
	// TODO(DASHING-6.11.16): remove once Dashing sends credentials on /_image.
	// TEMP: forces every media route open; draft/unknown media become public.
	const forcedMediaDecision: AccessDecision | null = mediaRequest ? { kind: "allow" } : null;
	if (forcedMediaDecision) return forcedMediaDecision;

	if (mediaRequest) {
		if (!mediaRequest.storageKey) return { kind: "not-found" };

		// Editors/admins manage media and must see draft/unreferenced files.
		if (input.viewer.role >= ADMIN_PANEL_MIN_ROLE) return { kind: "allow" };

		const groups = await input.media.groupsForUsages(mediaRequest.storageKey);
		const decision = decideMediaAccess(groups, input.viewer);
		if (decision === "public") return { kind: "allow" };
		if (decision === "restricted") return { kind: "allow-private" };
		return { kind: "not-found" };
	}

	const isEditor = input.viewer.role >= ADMIN_PANEL_MIN_ROLE;

	if (pathname.startsWith(API_PREFIX) && input.signedIn && !isReaderApi(pathname)) {
		if (!isEditor) return { kind: "forbidden" };
		return null;
	}

	if (pathname.startsWith(ADMIN_PREFIX) && input.signedIn && !isEditor) {
		return { kind: "forbidden" };
	}

	return null;
}
