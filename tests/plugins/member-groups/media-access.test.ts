import { describe, expect, it, vi } from "vitest";

import { ALL_MEMBERS_GROUP, type Viewer } from "../../../src/plugins/member-groups/access";
import {
	authorizeMedia,
	decideMediaAccess,
	type MediaAccess,
} from "../../../src/plugins/member-groups/media-access";

const anonymous: Viewer = { role: 0, groups: [] };
const member: Viewer = { role: 10, groups: ["team"] };
const admin: Viewer = { role: 50, groups: [] };

function access(groupsForUsages: string[][] | null): MediaAccess {
	return { groupsForUsages: vi.fn().mockResolvedValue(groupsForUsages) };
}

describe("decideMediaAccess", () => {
	it("denies media with no known content usage", () => {
		expect(decideMediaAccess([], anonymous)).toBe("denied");
	});

	it("makes media public when one using entry is public", () => {
		expect(decideMediaAccess([[], ["geheim"]], anonymous)).toBe("public");
	});

	it("restricts media to viewers of a using entry", () => {
		expect(decideMediaAccess([["team"]], member)).toBe("restricted");
	});

	it("denies media when the viewer cannot read any using entry", () => {
		expect(decideMediaAccess([["crew"]], member)).toBe("denied");
	});

	it("opens the all-members term to members only", () => {
		expect(decideMediaAccess([[ALL_MEMBERS_GROUP]], member)).toBe("restricted");
		expect(decideMediaAccess([[ALL_MEMBERS_GROUP]], anonymous)).toBe("denied");
	});

	it("lets admins see restricted media but keeps it private", () => {
		expect(decideMediaAccess([["geheim"]], admin)).toBe("restricted");
	});
});

describe("authorizeMedia", () => {
	it("denies keys that have no media row", async () => {
		const source = access(null);

		expect(await authorizeMedia("missing", anonymous, source)).toBe("denied");
	});

	it("denies media without usages", async () => {
		expect(await authorizeMedia("unused", anonymous, access([]))).toBe("denied");
	});

	it("loads groups for the key and applies the policy", async () => {
		const source = access([["team"]]);

		expect(await authorizeMedia("photo", member, source)).toBe("restricted");
		expect(source.groupsForUsages).toHaveBeenCalledWith("photo");
	});
});
