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
			(location: string) =>
				new Response(null, { status: 302, headers: { Location: location } }),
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

function mocks(groups: string[], usages: string[][] | null) {
	vi.mocked(findViewerByUserId).mockResolvedValue({ role: 10, groups });
	vi.mocked(createMediaAccess).mockReturnValue({
		groupsForUsages: vi.fn().mockResolvedValue(usages),
	});
}

describe("media gate", () => {
	it("denies the image endpoint for a viewer outside the media's groups", async () => {
		mocks(["crew"], [["family"]]);
		const next = okNext();
		const context = makeContext(
			"http://localhost/_image?href=/_emdash/api/media/file/secret.jpg&w=800",
			{ id: "member" },
		);

		const response = await handler(context, next);

		expect(response.status).toBe(404);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(next).not.toHaveBeenCalled();
	});

	it("keeps restricted image responses private, including validators", async () => {
		mocks(["family"], [["family"]]);
		const next = okNext();
		const context = makeContext(
			"http://localhost/_image?href=/_emdash/api/media/file/secret.jpg&w=800",
			{ id: "member" },
		);

		const response = await handler(context, next);

		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe(
			"private, max-age=0, must-revalidate",
		);
		expect(response.headers.get("Vary")).toBe("Cookie");
		expect(response.headers.get("ETag")).toBe('"abc"');
		expect(next).toHaveBeenCalledTimes(1);
	});

	it("keeps the login gate for anonymous image requests", async () => {
		mocks([], [[]]);
		const context = makeContext(
			"http://localhost/_image?href=/_emdash/api/media/file/public.jpg&w=200",
		);

		const response = await handler(context, okNext());

		expect(response.status).toBe(302);
		expect(response.headers.get("Location")?.startsWith("/login?next=")).toBe(
			true,
		);
	});

	it("leaves image requests for non-media sources untouched", async () => {
		mocks([], [[]]);
		const next = okNext();
		const context = makeContext("http://localhost/_image?href=/images/logo.png", {
			id: "member",
		});

		const response = await handler(context, next);

		expect(next).toHaveBeenCalledTimes(1);
		expect(createMediaAccess).not.toHaveBeenCalled();
		expect(response.headers.get("Cache-Control")).toBe(
			"public, max-age=0, must-revalidate",
		);
	});

	it("still gates the media file route itself", async () => {
		mocks(["crew"], [["family"]]);
		const next = okNext();
		const context = makeContext(
			"http://localhost/_emdash/api/media/file/secret.jpg",
			{ id: "member" },
		);

		const response = await handler(context, next);

		expect(response.status).toBe(404);
		expect(next).not.toHaveBeenCalled();
	});

	it("answers 404 for a broken file key without loading a viewer", async () => {
		mocks([], [[]]);
		const next = okNext();
		const context = makeContext(
			"http://localhost/_emdash/api/media/file/%E0%A4%A",
			{ id: "member" },
		);

		const response = await handler(context, next);

		expect(response.status).toBe(404);
		expect(next).not.toHaveBeenCalled();
		expect(findViewerByUserId).not.toHaveBeenCalled();
	});
});
