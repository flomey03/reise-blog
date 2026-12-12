import { describe, expect, it, vi } from "vitest";

vi.mock("emdash", () => ({
	getEntryTerms: vi.fn(),
	getTermsForEntries: vi.fn(),
}));

import { ALL_MEMBERS_GROUP, type Viewer } from "../../../src/plugins/member-groups/access";
import {
	authorizeMedia,
	decideMediaAccess,
	type MediaAccessDeps,
	type MediaUsage,
} from "../../../src/plugins/member-groups/media-access";

const anonymous: Viewer = { role: 0, groups: [] };
const member: Viewer = { role: 10, groups: ["team"] };
const admin: Viewer = { role: 50, groups: [] };

function usage(entryId: string, collection = "posts"): MediaUsage {
	return { collection, entryId };
}

function groups(entries: Record<string, string[]>): Map<string, string[]> {
	return new Map(Object.entries(entries));
}

function deps(
	usages: MediaUsage[] | null,
	groupsByEntry: Map<string, string[]> = new Map(),
): MediaAccessDeps {
	return {
		findUsages: vi.fn().mockResolvedValue(usages),
		findGroups: vi.fn().mockResolvedValue(groupsByEntry),
	};
}

describe("decideMediaAccess", () => {
	it("keeps unused media public", () => {
		expect(decideMediaAccess([], groups({}), anonymous)).toBe("public");
	});

	it("makes media public when one using entry is public", () => {
		const usages = [usage("public"), usage("secret")];
		const result = decideMediaAccess(
			usages,
			groups({ public: [], secret: ["geheim"] }),
			anonymous,
		);

		expect(result).toBe("public");
	});

	it("restricts media to viewers of a using entry", () => {
		const usages = [usage("secret")];
		const groupsByEntry = groups({ secret: ["team"] });

		expect(decideMediaAccess(usages, groupsByEntry, member)).toBe("restricted");
	});

	it("denies media when the viewer cannot read any using entry", () => {
		const usages = [usage("secret")];
		expect(decideMediaAccess(usages, groups({ secret: ["crew"] }), member)).toBe(
			"denied",
		);
	});

	it("opens the all-members term to members only", () => {
		const usages = [usage("all")];
		const groupsByEntry = groups({ all: [ALL_MEMBERS_GROUP] });

		expect(decideMediaAccess(usages, groupsByEntry, member)).toBe("restricted");
		expect(decideMediaAccess(usages, groupsByEntry, anonymous)).toBe("denied");
	});

	it("lets admins see restricted media but keeps it private", () => {
		const usages = [usage("secret")];
		expect(decideMediaAccess(usages, groups({ secret: ["geheim"] }), admin)).toBe(
			"restricted",
		);
	});

	it("treats entries with no group terms as public", () => {
		const usages = [usage("public")];
		expect(decideMediaAccess(usages, groups({ public: [] }), anonymous)).toBe(
			"public",
		);
	});

	it("treats a missing term lookup like an entry without terms", () => {
		const usages = [usage("unknown")];
		expect(decideMediaAccess(usages, new Map(), anonymous)).toBe("public");
	});
});

describe("authorizeMedia", () => {
	it("denies keys that have no media row", async () => {
		const access = deps(null);

		expect(await authorizeMedia("missing", anonymous, access)).toBe("denied");
		expect(access.findGroups).not.toHaveBeenCalled();
	});

	it("keeps media without usages public without a term query", async () => {
		const access = deps([]);

		expect(await authorizeMedia("logo", anonymous, access)).toBe("public");
		expect(access.findGroups).not.toHaveBeenCalled();
	});

	it("loads groups for the found usages and applies the policy", async () => {
		const usages = [usage("secret", "pages")];
		const access = deps(usages, groups({ secret: ["team"] }));

		expect(await authorizeMedia("photo", member, access)).toBe("restricted");
		expect(access.findGroups).toHaveBeenCalledWith(usages);
	});
});
