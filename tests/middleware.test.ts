import { describe, expect, it, vi } from "vitest";

vi.mock("../src/plugins/member-groups/members", () => ({
	resolveViewer: vi.fn(),
}));

vi.mock("../src/plugins/member-groups/media-store", () => ({
	createMediaAccess: vi.fn(),
}));

import { onRequest } from "../src/middleware";
import { resolveViewer } from "../src/plugins/member-groups/members";
import { createMediaAccess } from "../src/plugins/member-groups/media-store";

type Handler = (
	context: Record<string, unknown>,
	next: () => Promise<Response>,
) => Promise<Response>;

const handler = onRequest as unknown as Handler;

// TODO(DASHING-6.11.16): remove with the forced allow in decide-access.ts.
// Dashing 6.11.16 sends /_image without Authorization or cookies.
const FORCE_MEDIA_ALLOW = true;
const MEDIA_ALLOW_SKIP_REASON =
	"Temporary forced allow: Dashing sends /_image without credentials.";

function makeContext(url: string, user?: { id: string }) {
	const parsed = new URL(url);
	return {
		url: parsed,
		request: new Request(parsed),
		session: { get: vi.fn(async () => user) },
		locals: {},
		redirect: vi.fn(
			(location: string) => new Response(null, { status: 302, headers: { Location: location } }),
		),
	};
}

function okNext() {
	return vi.fn(
		async () =>
			new Response("image", {
				status: 200,
				headers: {
					"Cache-Control": "public, max-age=0, must-revalidate",
					ETag: '"abc"',
				},
			}),
	);
}

function mockViewer(role: number, groups: string[], usages: string[][] | null) {
	vi.mocked(resolveViewer).mockResolvedValue({ role, groups } as any);
	vi.mocked(createMediaAccess).mockReturnValue({
		groupsForUsages: vi.fn().mockResolvedValue(usages),
	} as any);
}

describe("middleware media gate", () => {
	it("denies image endpoint for a viewer outside the media groups", async (ctx) => {
		ctx.skip(FORCE_MEDIA_ALLOW, MEDIA_ALLOW_SKIP_REASON);
		mockViewer(10, ["crew"], [["family"]]);
		const next = okNext();
		const response = await handler(
			makeContext("http://localhost/_image?href=/_emdash/api/media/file/secret.jpg&w=800", { id: "member" }),
			next,
		);
		expect(response.status).toBe(404);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(next).not.toHaveBeenCalled();
	});

	it("serves restricted media as private (no shared cache)", async (ctx) => {
		ctx.skip(FORCE_MEDIA_ALLOW, MEDIA_ALLOW_SKIP_REASON);
		mockViewer(10, ["family"], [["family"]]);
		const next = okNext();
		const response = await handler(
			makeContext("http://localhost/_image?href=/_emdash/api/media/file/secret.jpg&w=800", { id: "member" }),
			next,
		);
		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("private, max-age=0, must-revalidate");
		expect(response.headers.get("Vary")).toBe("Cookie");
		expect(response.headers.get("ETag")).toBe('"abc"');
		expect(next).toHaveBeenCalledTimes(1);
	});

	it("allows anonymous image requests for public media (no login redirect)", async () => {
		mockViewer(0, [], [[]]);
		const next = okNext();
		const response = await handler(
			makeContext("http://localhost/_image?href=/_emdash/api/media/file/public.jpg&w=200"),
			next,
		);
		expect(response.status).toBe(200);
		expect(next).toHaveBeenCalledTimes(1);
	});

	it("returns 404 (not login redirect) for anonymous restricted media", async (ctx) => {
		ctx.skip(FORCE_MEDIA_ALLOW, MEDIA_ALLOW_SKIP_REASON);
		mockViewer(0, [], [["family"]]);
		const next = okNext();
		const response = await handler(
			makeContext("http://localhost/_image?href=/_emdash/api/media/file/secret.jpg&w=200"),
			next,
		);
		expect(response.status).toBe(404);
		expect(next).not.toHaveBeenCalled();
	});

	it("allows editors/admins to read unreferenced media", async () => {
		mockViewer(20, [], []);
		const next = okNext();
		const response = await handler(
			makeContext("http://localhost/_image?href=/_emdash/api/media/file/draft.jpg&w=200", { id: "editor" }),
			next,
		);
		expect(response.status).toBe(200);
		expect(next).toHaveBeenCalledTimes(1);
	});

	it("leaves non-media image requests untouched", async () => {
		mockViewer(10, [], [[]]);
		const next = okNext();
		const response = await handler(makeContext("http://localhost/_image?href=/images/logo.png", { id: "member" }), next);
		expect(next).toHaveBeenCalledTimes(1);
		expect(createMediaAccess).not.toHaveBeenCalled();
		expect(response.headers.get("Cache-Control")).toBe("public, max-age=0, must-revalidate");
	});

	it("gates the media file route itself", async (ctx) => {
		ctx.skip(FORCE_MEDIA_ALLOW, MEDIA_ALLOW_SKIP_REASON);
		mockViewer(10, ["crew"], [["family"]]);
		const next = okNext();
		const response = await handler(makeContext("http://localhost/_emdash/api/media/file/secret.jpg", { id: "member" }), next);
		expect(response.status).toBe(404);
		expect(next).not.toHaveBeenCalled();
	});

	it("answers 404 for a broken file key without loading a viewer", async () => {
		mockViewer(10, [], [[]]);
		const next = okNext();
		const response = await handler(makeContext("http://localhost/_emdash/api/media/file/%E0%A4%A", { id: "member" }), next);
		expect(response.status).toBe(404);
		expect(next).not.toHaveBeenCalled();
		expect(resolveViewer).not.toHaveBeenCalled();
	});

	it("lets anonymous users through to EmDash admin (EmDash shows its own login)", async () => {
		vi.mocked(resolveViewer).mockResolvedValue(null);
		vi.mocked(createMediaAccess).mockReturnValue({ groupsForUsages: vi.fn().mockResolvedValue([]) } as any);
		const next = vi.fn(async () => new Response("emdash login", { status: 200 }));
		const response = await handler(makeContext("http://localhost/_emdash/admin"), next);
		expect(response.status).toBe(200);
		expect(next).toHaveBeenCalledTimes(1);
	});

	it("forbids signed-in non-editors from admin shell", async () => {
		mockViewer(10, [], []);
		const next = okNext();
		const response = await handler(makeContext("http://localhost/_emdash/admin", { id: "member" }), next);
		expect(response.status).toBe(403);
		expect(next).not.toHaveBeenCalled();
	});
});

/**
 * Production builds rename the session cookie to `__Host-astro-session`.
 * Sessions created before that change still carry `astro-session`, which
 * EmDash adopts in its own middleware. The site's media gate runs earlier, so
 * it has to adopt the legacy cookie itself before resolving the viewer.
 * Otherwise editors can log in and upload, but every media request looks
 * anonymous and gets a 404 ("?" / unavailable image).
 */
const LEGACY_SESSION_COOKIE = "astro-session";
const HOST_SESSION_COOKIE = "__Host-astro-session";

function makeLegacySessionContext(url: string, sessionId: string, user: { id: string }) {
	const values = new Map<string, string>([[LEGACY_SESSION_COOKIE, sessionId]]);
	const parsed = new URL(url);
	const cookies = {
		get: vi.fn((name: string) => {
			const value = values.get(name);
			return value === undefined ? undefined : { name, value };
		}),
		set: vi.fn((name: string, value: string) => {
			values.set(name, value);
		}),
		delete: vi.fn((name: string) => {
			values.delete(name);
		}),
	};

	return {
		url: parsed,
		request: new Request(parsed),
		cookies,
		// Astro's session only sees the renamed cookie. It resolves once the
		// legacy value has been copied to the `__Host-` name in the same request.
		session: {
			get: vi.fn(async (key: string) =>
				key === "user" && values.has(HOST_SESSION_COOKIE) ? user : undefined,
			),
		},
		locals: {},
		redirect: vi.fn(
			(location: string) => new Response(null, { status: 302, headers: { Location: location } }),
		),
	};
}

describe("middleware media gate with a legacy session cookie", () => {
	it("lets an admin load a new/draft image after the session cookie was renamed", async () => {
		vi.mocked(resolveViewer).mockImplementation(async (context: any) => {
			const hasHost = Boolean(context.cookies?.get?.(HOST_SESSION_COOKIE)?.value);
			if (!hasHost) {
				// Mirrors adopt-then-read: old cookie is copied to the host name.
				const legacy = context.cookies?.get?.(LEGACY_SESSION_COOKIE)?.value;
				if (legacy) context.cookies.set(HOST_SESSION_COOKIE, legacy, { path: "/", secure: true, httpOnly: true, sameSite: "lax" });
			}
			const user = await context.session?.get("user");
			return user?.id === "admin" ? ({ role: 50, groups: [] } as any) : null;
		});
		vi.mocked(createMediaAccess).mockReturnValue({ groupsForUsages: vi.fn().mockResolvedValue([]) } as any);
		const context = makeLegacySessionContext(
			"http://localhost/_image?href=/_emdash/api/media/file/new-upload.jpg&w=800",
			"legacy-session-id",
			{ id: "admin" },
		);
		const next = okNext();

		const response = await handler(context, next);

		expect(response.status).toBe(200);
		expect(next).toHaveBeenCalledTimes(1);
		expect(context.cookies.set).toHaveBeenCalledWith(
			HOST_SESSION_COOKIE,
			"legacy-session-id",
			expect.objectContaining({
				path: "/",
				secure: true,
				httpOnly: true,
			}),
		);
	});

	it("lets an admin load the media file route with the legacy session cookie", async () => {
		vi.mocked(resolveViewer).mockImplementation(async (context: any) => {
			const legacy = context.cookies?.get?.(LEGACY_SESSION_COOKIE)?.value;
			if (legacy) context.cookies.set(HOST_SESSION_COOKIE, legacy, { path: "/", secure: true, httpOnly: true, sameSite: "lax" });
			const user = await context.session?.get("user");
			return user?.id === "admin" ? ({ role: 50, groups: [] } as any) : null;
		});
		vi.mocked(createMediaAccess).mockReturnValue({ groupsForUsages: vi.fn().mockResolvedValue([]) } as any);
		const context = makeLegacySessionContext(
			"http://localhost/_emdash/api/media/file/new-upload.jpg",
			"legacy-session-id",
			{ id: "admin" },
		);
		const next = okNext();

		const response = await handler(context, next);

		expect(response.status).toBe(200);
		expect(next).toHaveBeenCalledTimes(1);
	});
});

/**
 * Dashing and other OAuth clients authenticate with `Authorization: Bearer`,
 * not with the admin session cookie. Their media requests hit this gate before
 * EmDash's own bearer auth resolves `locals.user`, so the viewer must be
 * resolved by the same unified resolver.
 */
function makeBearerContext(url: string, token?: string) {
	const parsed = new URL(url);
	return {
		url: parsed,
		request: new Request(parsed, {
			headers: token ? { Authorization: `Bearer ${token}` } : {},
		}),
		cookies: {
			get: vi.fn(() => undefined),
			set: vi.fn(),
			delete: vi.fn(),
		},
		session: { get: vi.fn(async () => undefined) },
		locals: {},
		redirect: vi.fn(
			(location: string) => new Response(null, { status: 302, headers: { Location: location } }),
		),
	};
}

describe("middleware media gate with an OAuth bearer token", () => {
	it("lets a Dashing-style OAuth client load new/draft media with its bearer token", async () => {
		vi.mocked(resolveViewer).mockResolvedValue({ role: 50, groups: [] } as any);
		const context = makeBearerContext(
			"http://localhost/_image?href=/_emdash/api/media/file/new-upload.jpg&w=800",
			"ec_oat_valid",
		);
		const next = okNext();

		const response = await handler(context, next);

		expect(response.status).toBe(200);
		expect(next).toHaveBeenCalledTimes(1);
		expect(resolveViewer).toHaveBeenCalledWith(context);
	});

	it("still denies an invalid bearer token", async (ctx) => {
		ctx.skip(FORCE_MEDIA_ALLOW, MEDIA_ALLOW_SKIP_REASON);
		vi.mocked(resolveViewer).mockResolvedValue(null);
		const context = makeBearerContext(
			"http://localhost/_emdash/api/media/file/new-upload.jpg",
			"ec_oat_invalid",
		);
		const next = okNext();

		const response = await handler(context, next);

		expect(response.status).toBe(404);
		expect(next).not.toHaveBeenCalled();
	});
});
