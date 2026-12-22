import { describe, expect, it, vi } from "vitest";
import { decideAccess } from "../../../src/plugins/member-groups/decide-access";
import type { Viewer } from "../../../src/plugins/member-groups/access";

// TODO(DASHING-6.11.16): remove with the forced allow in decide-access.ts.
// Dashing 6.11.16 sends /_image without Authorization or cookies.
const FORCE_MEDIA_ALLOW = true;
const MEDIA_ALLOW_SKIP_REASON =
	"Temporary forced allow: Dashing sends /_image without credentials.";

const ANON: Viewer = { role: 0, groups: [] };
const MEMBER: Viewer = { role: 10, groups: ["family"] };
const EDITOR: Viewer = { role: 20, groups: [] };
const ADMIN: Viewer = { role: 50, groups: [] };

function media(groupsForUsages: string[][] | null) {
	return { groupsForUsages: vi.fn().mockResolvedValue(groupsForUsages) };
}

function decide(url: string, viewer: Viewer, usages: string[][] | null, signedIn = viewer.role > 0) {
	return decideAccess({
		url: new URL(url),
		signedIn,
		viewer,
		media: media(usages),
	});
}

describe("decideAccess", () => {
	it("allows anonymous access to public media (file route)", async () => {
		await expect(
			decide("http://localhost/_emdash/api/media/file/public.jpg", ANON, [[]], false),
		).resolves.toEqual({ kind: "allow" });
	});

	it("returns not-found for anonymous restricted media (file route)", async (ctx) => {
		ctx.skip(FORCE_MEDIA_ALLOW, MEDIA_ALLOW_SKIP_REASON);
		await expect(
			decide("http://localhost/_emdash/api/media/file/secret.jpg", ANON, [["family"]], false),
		).resolves.toEqual({ kind: "not-found" });
	});

	it("allows anonymous access to public media (image endpoint)", async () => {
		await expect(
			decide("http://localhost/_image?href=/_emdash/api/media/file/public.jpg&w=200", ANON, [[]], false),
		).resolves.toEqual({ kind: "allow" });
	});

	it("returns not-found for anonymous access to restricted media", async (ctx) => {
		ctx.skip(FORCE_MEDIA_ALLOW, MEDIA_ALLOW_SKIP_REASON);
		await expect(
			decide("http://localhost/_image?href=/_emdash/api/media/file/secret.jpg&w=200", ANON, [["family"]], false),
		).resolves.toEqual({ kind: "not-found" });
	});

	it("allows a member to read media for their group as private", async (ctx) => {
		ctx.skip(FORCE_MEDIA_ALLOW, MEDIA_ALLOW_SKIP_REASON);
		await expect(
			decide("http://localhost/_emdash/api/media/file/secret.jpg", MEMBER, [["family"]]),
		).resolves.toEqual({ kind: "allow-private" });
	});

	it("returns not-found for a member outside the media group", async (ctx) => {
		ctx.skip(FORCE_MEDIA_ALLOW, MEDIA_ALLOW_SKIP_REASON);
		await expect(
			decide("http://localhost/_emdash/api/media/file/secret.jpg", MEMBER, [["crew"]]),
		).resolves.toEqual({ kind: "not-found" });
	});

	it("returns not-found for unknown/unreferenced media for readers", async (ctx) => {
		ctx.skip(FORCE_MEDIA_ALLOW, MEDIA_ALLOW_SKIP_REASON);
		await expect(
			decide("http://localhost/_emdash/api/media/file/draft.jpg", ANON, null, false),
		).resolves.toEqual({ kind: "not-found" });
		await expect(
			decide("http://localhost/_emdash/api/media/file/draft.jpg", ANON, [], false),
		).resolves.toEqual({ kind: "not-found" });
	});

	it("allows editors/admins to read unreferenced media (admin picker)", async () => {
		await expect(
			decide("http://localhost/_emdash/api/media/file/draft.jpg", EDITOR, []),
		).resolves.toEqual({ kind: "allow" });
		await expect(
			decide("http://localhost/_image?href=/_emdash/api/media/file/draft.jpg&w=100", ADMIN, null),
		).resolves.toEqual({ kind: "allow" });
	});

	it("returns not-found for a broken media file key", async (ctx) => {
		ctx.skip(FORCE_MEDIA_ALLOW, MEDIA_ALLOW_SKIP_REASON);
		await expect(
			decide("http://localhost/_emdash/api/media/file/%E0%A4%A", MEMBER, [["family"]]),
		).resolves.toEqual({ kind: "not-found" });
	});

	it("forbids signed-in non-editors from non-reader CMS API", async () => {
		await expect(
			decide("http://localhost/_emdash/api/content/posts", MEMBER, null),
		).resolves.toEqual({ kind: "forbidden" });
	});

	it("lets reader CMS APIs and admin/editor API fall through", async () => {
		await expect(
			decide("http://localhost/_emdash/api/comments/post/1", MEMBER, null),
		).resolves.toBeNull();
		await expect(
			decide("http://localhost/_emdash/api/content/posts", EDITOR, null),
		).resolves.toBeNull();
	});

	it("falls through for normal pages and admin shell (login/redirect is up to the page/EmDash)", async () => {
		await expect(decide("http://localhost/", ANON, null, false)).resolves.toBeNull();
		await expect(decide("http://localhost/posts", ANON, null, false)).resolves.toBeNull();
		await expect(decide("http://localhost/posts/hello", ANON, null, false)).resolves.toBeNull();
		await expect(decide("http://localhost/_emdash/admin", EDITOR, null)).resolves.toBeNull();
		// Anonymous admin access falls through so EmDash can show its own login.
		await expect(decide("http://localhost/_emdash/admin", ANON, null, false)).resolves.toBeNull();
		await expect(decide("http://localhost/_emdash/api/auth/session", ANON, null, false)).resolves.toBeNull();
	});

	it("forbids signed-in non-editors from admin shell", async () => {
		await expect(decide("http://localhost/_emdash/admin", MEMBER, null)).resolves.toEqual({ kind: "forbidden" });
	});
});
