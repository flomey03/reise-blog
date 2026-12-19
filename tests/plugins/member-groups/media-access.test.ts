import { describe, expect, it } from "vitest";
import type { Viewer } from "../../../src/plugins/member-groups/access";
import { decideMediaAccess } from "../../../src/plugins/member-groups/media-access";

const anonymous: Viewer = { role: 0, groups: [] };
const member: Viewer = { role: 10, groups: ["family"] };
const admin: Viewer = { role: 50, groups: [] };

describe("decideMediaAccess", () => {
	it("denies unknown media", () => {
		expect(decideMediaAccess(null, anonymous)).toBe("denied");
	});

	it("denies media with no published usages", () => {
		expect(decideMediaAccess([], anonymous)).toBe("denied");
	});

	it("allows public media for anonymous visitors", () => {
		expect(decideMediaAccess([[]], anonymous)).toBe("public");
	});

	it("denies restricted media to anonymous visitors", () => {
		expect(decideMediaAccess([["family"]], anonymous)).toBe("denied");
	});

	it("allows restricted media to a matching member", () => {
		expect(decideMediaAccess([["family"]], member)).toBe("restricted");
	});

	it("denies restricted media to a non-matching member", () => {
		expect(decideMediaAccess([["crew"]], member)).toBe("denied");
	});

	it("keeps mixed public/restricted media public when readable", () => {
		expect(decideMediaAccess([["family"], []], anonymous)).toBe("public");
	});

	it("treats editors/admins as allowed (defensive)", () => {
		expect(decideMediaAccess(null, admin)).toBe("public");
	});
});
