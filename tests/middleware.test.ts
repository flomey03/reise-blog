import { describe, expect, it, vi } from "vitest";

vi.mock("../src/plugins/member-groups/members", () => ({
	findViewerByUserId: vi.fn(),
}));

vi.mock("../src/plugins/member-groups/media-store", () => ({
	createMediaAccess: vi.fn(),
}));

import { onRequest } from "../src/middleware";
import { findViewerByUserId } from "../src/plugins/member-groups/members";
import { createMediaAccess } from "../src/plugins/member-groups/media-store";

type Handler = (
	context: Record<string, unknown>,
	next: () => Promise<Response>,
) => Promise<Response>;

const handler = onRequest as unknown as Handler;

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
	vi.mocked(findViewerByUserId).mockResolvedValue({ role, groups } as any);
	vi.mocked(createMediaAccess).mockReturnValue({
		groupsForUsages: vi.fn().mockResolvedValue(usages),
	} as any);
}

describe("middleware media gate", () => {
	it("denies image endpoint for a viewer outside the media groups", async () => {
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

	it("serves restricted media as private (no shared cache)", async () => {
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

	it("returns 404 (not login redirect) for anonymous restricted media", async () => {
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

	it("gates the media file route itself", async () => {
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
		expect(findViewerByUserId).not.toHaveBeenCalled();
	});

	it("lets anonymous users through to EmDash admin (EmDash shows its own login)", async () => {
		mockViewer(0, [], []);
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
