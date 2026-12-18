import { matchInternalMediaKey } from "emdash/media/image-endpoint";

/**
 * URL helpers for EmDash's media routes.
 *
 * The file route serves `<_emdash/api/media/file>/<storage key>` and is public
 * in EmDash itself. The image endpoint reads the same files directly from
 * storage via its `href` parameter, without going through the file route, so
 * the site middleware has to gate both paths with the same key.
 */
export const MEDIA_FILE_PREFIX = "/_emdash/api/media/file/";
export const IMAGE_ENDPOINT_PATH = "/_image";

/**
 * Key used by EmDash's public file route.
 *
 * Astro normalises and decodes `context.url.pathname` before middleware runs.
 * The file route receives that same pathname, so the key must be passed on
 * unchanged. Decoding it here again would turn reserved escapes such as `%2F`
 * into different characters and could authorise a different key than the one
 * the route actually serves.
 */
export function mediaStorageKey(pathname: string): string | null {
	if (!pathname.startsWith(MEDIA_FILE_PREFIX)) return null;
	const key = pathname.slice(MEDIA_FILE_PREFIX.length);
	if (!key) return null;
	try {
		// Reject broken escapes, just as EmDash's file route does.
		decodeURI(key);
	} catch {
		return null;
	}
	return key;
}

/** Key used by EmDash's wrapped image endpoint for an `href` value. */
export function imageMediaStorageKey(href: string | null | undefined): string | null {
	return matchInternalMediaKey(href);
}

/**
 * Either media route, reduced to one key for the shared access decision.
 * `null` means "not a media request"; a file route with a broken key still has
 * to be reported as a media request so the middleware can answer 404.
 */
export type MediaRequest =
	| { kind: "file"; storageKey: string | null }
	| { kind: "image"; storageKey: string };

export function findMediaRequest(url: URL): MediaRequest | null {
	if (url.pathname === IMAGE_ENDPOINT_PATH) {
		const storageKey = imageMediaStorageKey(url.searchParams.get("href"));
		return storageKey ? { kind: "image", storageKey } : null;
	}
	if (url.pathname.startsWith(MEDIA_FILE_PREFIX)) {
		return { kind: "file", storageKey: mediaStorageKey(url.pathname) };
	}
	return null;
}
