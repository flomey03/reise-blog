import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("emdash", () => ({
	getTermsForEntries: vi.fn(),
}));

vi.mock("emdash/middleware", () => ({
	withEmDashRuntime: vi.fn(),
}));

import { withEmDashRuntime } from "emdash/middleware";
import {
	createMediaAccess,
	publicMediaIds,
} from "../../../src/plugins/member-groups/media-store";

function mockRuntime(db: unknown) {
	vi.mocked(withEmDashRuntime).mockReset();
	vi.mocked(withEmDashRuntime).mockImplementation(async (callback) => {
		const run = callback as (context: { db: unknown }) => Promise<unknown>;
		return (await run({ db })) as never;
	});
}

function fakeDb({
	media,
	options = [],
	bylines = [],
	usageRows = [],
	posts = [],
	pages = [],
}: {
	media?: { id: string };
	options?: Array<{ name: string; value: string }>;
	bylines?: Array<{ avatar_media_id: string | null }>;
	usageRows?: Array<{ collection_slug: string | null; content_id: string | null }>;
	posts?: Array<{ id: string }>;
	pages?: Array<{ id: string }>;
} = {}) {
	return {
		selectFrom(table: string) {
			if (table === "media") {
				return {
					select: () => ({
						where: () => ({ executeTakeFirst: async () => media }),
					}),
				};
			}
			if (table === "options") {
				return {
					select: () => ({ where: () => ({ execute: async () => options }) }),
				};
			}
			if (table === "_emdash_bylines") {
				return {
					select: () => ({ where: () => ({ execute: async () => bylines }) }),
				};
			}
			if (table === "_emdash_media_usage as usage") {
				const q: any = {
					innerJoin: () => q,
					select: () => q,
					where: () => q,
					distinct: () => q,
					execute: async () => usageRows,
				};
				return q;
			}
			if (table === "ec_posts" || table === "ec_pages") {
				const rows = table === "ec_posts" ? posts : pages;
				const q: any = {
					select: () => q,
					where: () => q,
					execute: async () => rows,
				};
				return q;
			}
			throw new Error(`Unexpected table: ${table}`);
		},
	};
}

beforeEach(() => {
	vi.mocked(withEmDashRuntime).mockReset();
});

describe("publicMediaIds", () => {
	it("reads logo and favicon media references", () => {
		const ids = publicMediaIds(
			[
				{
					name: "site:logo",
					value: JSON.stringify({ mediaId: "logo-id", alt: "Weitwinkel" }),
				},
				{ name: "site:favicon", value: JSON.stringify({ mediaId: "favicon-id" }) },
			],
			[],
		);

		expect([...ids]).toEqual(["logo-id", "favicon-id"]);
	});

	it("reads the nested default OG image", () => {
		const ids = publicMediaIds(
			[
				{
					name: "site:seo",
					value: JSON.stringify({
						titleSeparator: " · ",
						defaultOgImage: { mediaId: "og-id" },
					}),
				},
			],
			[],
		);

		expect([...ids]).toEqual(["og-id"]);
	});

	it("includes byline avatars and ignores invalid settings", () => {
		const ids = publicMediaIds(
			[
				{ name: "site:logo", value: "not json" },
				{ name: "site:seo", value: JSON.stringify({ titleSeparator: " · " }) },
			],
			["avatar-id", null],
		);

		expect([...ids]).toEqual(["avatar-id"]);
	});
});

describe("createMediaAccess", () => {
	it("treats a site logo as a public usage without touching the usage index", async () => {
		mockRuntime(
			fakeDb({
				media: { id: "logo-id" },
				options: [
					{ name: "site:logo", value: JSON.stringify({ mediaId: "logo-id" }) },
				],
			}),
		);

		expect(await createMediaAccess().groupsForUsages("logo.jpg")).toEqual([[]]);
	});

	it("returns null for an unknown storage key", async () => {
		mockRuntime(fakeDb());

		expect(await createMediaAccess().groupsForUsages("missing.jpg")).toBeNull();
	});

	it("falls back to published content fields when usage index is empty", async () => {
		const { getTermsForEntries } = await import("emdash");
		vi.mocked(getTermsForEntries).mockResolvedValue(new Map([["post-1", []]]) as any);
		mockRuntime(
			fakeDb({
				media: { id: "media-1" },
				usageRows: [],
				posts: [{ id: "post-1" }],
			}),
		);

		expect(await createMediaAccess().groupsForUsages("photo.jpg")).toEqual([[]]);
	});
});
