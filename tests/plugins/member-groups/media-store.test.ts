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
}: {
	media?: { id: string };
	options?: Array<{ name: string; value: string }>;
	bylines?: Array<{ avatar_media_id: string | null }>;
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
});
