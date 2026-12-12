/**
 * URL helpers for EmDash's built-in media file route.
 *
 * The route serves `<_emdash/api/media/file>/<storage key>` and is public in
 * EmDash itself, so the site middleware has to turn the URL back into the key
 * before it can apply the content access policy.
 */
export const MEDIA_FILE_PREFIX = "/_emdash/api/media/file/";

export function mediaStorageKey(pathname: string): string | null {
	if (!pathname.startsWith(MEDIA_FILE_PREFIX)) return null;
	const encoded = pathname.slice(MEDIA_FILE_PREFIX.length);
	if (!encoded) return null;
	try {
		return decodeURIComponent(encoded);
	} catch {
		return null;
	}
}
