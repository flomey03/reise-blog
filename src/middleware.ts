import { defineMiddleware } from "astro:middleware";
import { ANONYMOUS, type Viewer } from "./plugins/member-groups/access";
import { authorizeMedia } from "./plugins/member-groups/media-access";
import { createMediaAccess } from "./plugins/member-groups/media-store";
import {
	IMAGE_ENDPOINT_PATH,
	MEDIA_FILE_PREFIX,
	imageMediaStorageKey,
	mediaStorageKey,
} from "./plugins/member-groups/media-url";
import { findViewerByUserId } from "./plugins/member-groups/members";
import { ADMIN_PANEL_MIN_ROLE } from "./plugins/member-groups/roles";

/**
 * Three rules, applied before EmDash renders anything:
 *
 * 1. Readers never see the CMS shell or its API. EmDash guards the API by
 *    permission, but `content:read` already applies to Subscribers — which in
 *    this members-only site would expose every published post, including ones
 *    restricted to another member group. So the CMS API is closed to anyone
 *    below Contributor, apart from the reader paths the site itself uses.
 * 2. The site is a members area. Anonymous visitors are sent to the login page,
 *    which doubles as the "you are not signed in" landing page and remembers
 *    where they wanted to go. Only the two detail routes are reachable: they
 *    fetch the entry first and apply the audience rule themselves (canRead),
 *    so an entry with no member-group is public. Everything else — archives,
 *    search, feeds, admin — stays closed here.
 * 3. Uploaded files inherit the audience of the entries that use them, so a
 *    featured image cannot bypass the member-group rule of its post. This
 *    covers both the file route and EmDash's image endpoint, which reads the
 *    same files from storage without going through that route.
 */

const ADMIN_PREFIX = "/_emdash/admin";
const CMS_PREFIX = "/_emdash";
const API_PREFIX = "/_emdash/api/";

/**
 * CMS API paths readers still need: avatars/featured images and commenting.
 * EmDash serves both without a session. Media is gated below by the content it
 * is used in; comments keep EmDash's own public behaviour.
 */
const READER_API_PREFIXES = [MEDIA_FILE_PREFIX, "/_emdash/api/comments/"];

/** Reachable without a session: signing in, plus static and machine routes. */
const PUBLIC_PATHS = new Set([
	"/login",
	"/login/confirm",
	"/no-access",
	"/favicon.ico",
	"/robots.txt",
]);

const PUBLIC_PREFIXES = ["/api/", "/_astro/", "/fonts/", "/_emdash/api/media/"];

/**
 * Detail routes decide access for themselves after loading the entry. Leaving
 * them through here is what makes "no member-group = public" actually work for
 * anonymous visitors; every other content route stays behind the login gate.
 */
const PUBLIC_DETAIL_PREFIXES = ["/pages/", "/posts/"];

function isPublic(pathname: string): boolean {
	if (PUBLIC_PATHS.has(pathname)) return true;
	if (PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return true;
	if (PUBLIC_DETAIL_PREFIXES.some((prefix) => pathname.startsWith(prefix)))
		return true;
	return pathname.startsWith("/_emdash/api/");
}

function isReaderApi(pathname: string): boolean {
	return READER_API_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function forbidden(): Response {
	return new Response(
		JSON.stringify({
			success: false,
			error: { code: "FORBIDDEN", message: "This area is for editors." },
		}),
		{ status: 403, headers: { "Content-Type": "application/json" } },
	);
}

function notFound(): Response {
	return new Response("Not found", {
		status: 404,
		headers: {
			"Content-Type": "text/plain; charset=utf-8",
			"Cache-Control": "no-store",
		},
	});
}

/**
 * Restricted media may stay in the viewer's browser cache (including 304
 * revalidation) but must not be stored by shared caches.
 */
function privateMediaResponse(response: Response): Response {
	const headers = new Headers(response.headers);
	headers.set("Cache-Control", "private, max-age=0, must-revalidate");
	headers.append("Vary", "Cookie");
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}

async function loadViewer(
	sessionUser: { id: string } | null | undefined,
): Promise<Viewer> {
	if (!sessionUser) return ANONYMOUS;
	return (await findViewerByUserId(sessionUser.id)) ?? ANONYMOUS;
}

export const onRequest = defineMiddleware(async (context, next) => {
	const { pathname } = context.url;
	const sessionUser = await context.session?.get("user");
	const signedIn = Boolean(sessionUser);

	// The image endpoint reads media bytes straight from storage using `href`;
	// it never makes a request to the file route gated below. Apply the same
	// policy to its source, including private cache headers for restricted files.
	if (pathname === IMAGE_ENDPOINT_PATH) {
		const storageKey = imageMediaStorageKey(context.url.searchParams.get("href"));
		if (storageKey) {
			const viewer = await loadViewer(sessionUser);
			const decision = await authorizeMedia(
				storageKey,
				viewer,
				createMediaAccess(),
			);
			if (decision === "denied") return notFound();

			// Keep the existing login gate for image requests without a session.
			if (!signedIn) {
				const target = `${pathname}${context.url.search}`;
				return context.redirect(`/login?next=${encodeURIComponent(target)}`);
			}

			const response = await next();
			return decision === "restricted"
				? privateMediaResponse(response)
				: response;
		}
	}

	// /_emdash/* keeps EmDash's own behaviour (login, setup, API).
	if (pathname.startsWith(CMS_PREFIX)) {
		if (pathname.startsWith(MEDIA_FILE_PREFIX)) {
			// Media inherits the access of the entries that use it. Unknown or
			// forbidden files look missing, so their existence is not revealed.
			const storageKey = mediaStorageKey(pathname);
			if (!storageKey) return notFound();

			const viewer = await loadViewer(sessionUser);
			const decision = await authorizeMedia(
				storageKey,
				viewer,
				createMediaAccess(),
			);
			if (decision === "denied") return notFound();

			const response = await next();
			return decision === "restricted"
				? privateMediaResponse(response)
				: response;
		}

		if (pathname.startsWith(API_PREFIX) && signedIn && !isReaderApi(pathname)) {
			// Our middleware runs before EmDash's auth middleware, so locals.user
			// isn't populated yet. Read the role from the same users table EmDash
			// uses, keyed by the id stored in the session.
			const viewer = await loadViewer(sessionUser);
			if (viewer.role < ADMIN_PANEL_MIN_ROLE) return forbidden();
		}

		const response = await next();
		if (!pathname.startsWith(ADMIN_PREFIX) || !signedIn) return response;

		const role = context.locals.user?.role ?? 0;
		if (role >= ADMIN_PANEL_MIN_ROLE) return response;
		return context.redirect("/");
	}

	if (signedIn || isPublic(pathname)) return next();

	if (context.request.method !== "GET" && context.request.method !== "HEAD") {
		return next();
	}

	const target = `${pathname}${context.url.search}`;
	return context.redirect(`/login?next=${encodeURIComponent(target)}`);
});
