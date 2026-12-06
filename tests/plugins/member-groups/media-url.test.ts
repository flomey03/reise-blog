import { describe, expect, it } from "vitest";
import { mediaStorageKey } from "../../../src/plugins/member-groups/media-url";

describe("mediaStorageKey", () => {
	it("extracts a plain storage key", () => {
		expect(
			mediaStorageKey("/_emdash/api/media/file/2026/07/photo.jpg"),
		).toBe("2026/07/photo.jpg");
	});

	it("decodes keys that were URL-encoded", () => {
		expect(
			mediaStorageKey("/_emdash/api/media/file/2026/07/mein%20foto.jpg"),
		).toBe("2026/07/mein foto.jpg");
	});

	it("rejects paths outside the media route", () => {
		expect(mediaStorageKey("/_emdash/api/media/other/photo.jpg")).toBeNull();
	});

	it("rejects an empty key", () => {
		expect(mediaStorageKey("/_emdash/api/media/file/")).toBeNull();
	});

	it("rejects malformed percent escapes", () => {
		expect(mediaStorageKey("/_emdash/api/media/file/%E0%A4%A")).toBeNull();
	});
});
