import { defineMiddleware } from "astro:middleware";
import { ANONYMOUS, type Viewer } from "./plugins/member-groups/access";
import { decideAccess } from "./plugins/member-groups/decide-access";
import { createMediaAccess } from "./plugins/member-groups/media-store";
import { findMediaRequest } from "./plugins/member-groups/media-url";
import { findViewerByUserId } from "./plugins/member-groups/members";

/**
 * Thin wrapper around decideAccess(). The middleware only enforces rules that
 * can't be decided by the content page (media access, CMS API/editor gating).
 * Content pages decide their own login/no-access redirects from member groups.
 */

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

async function loadViewer(sessionUser: { id: string } | null | undefined): Promise<Viewer> {
	if (!sessionUser) return ANONYMOUS;
	return (await findViewerByUserId(sessionUser.id)) ?? ANONYMOUS;
}

export const onRequest = defineMiddleware(async (context, next) => {
	const { pathname } = context.url;
	const sessionUser = await context.session?.get("user");
	const signedIn = Boolean(sessionUser);

	const mediaRequest = findMediaRequest(context.url);
	if (mediaRequest && !mediaRequest.storageKey) return notFound();

	// Load viewer only when a decision needs it.
	const needsViewer = Boolean(mediaRequest) || (signedIn && pathname.startsWith("/_emdash"));
	const viewer = needsViewer ? await loadViewer(sessionUser) : ANONYMOUS;

	const decision = await decideAccess({
		url: context.url,
		signedIn,
		viewer,
		media: { groupsForUsages: (key) => createMediaAccess().groupsForUsages(key) },
	});

	if (!decision) return next();

	switch (decision.kind) {
		case "allow":
			return next();
		case "allow-private":
			return privateMediaResponse(await next());
		case "not-found":
			return notFound();
		case "forbidden":
			return forbidden();
	}
});
