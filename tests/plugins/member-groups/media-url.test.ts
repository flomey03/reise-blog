import { describe, expect, it } from "vitest";
import {
	imageMediaStorageKey,
	mediaStorageKey,
} from "../../../src/plugins/member-groups/media-url";

describe("mediaStorageKey", () => {
	it("extracts a plain storage key", () => {
		expect(
			mediaStorageKey("/_emdash/api/media/file/2026/07/photo.jpg"),
		).toBe("2026/07/photo.jpg");
	});

	it("keeps a decoded key as Astro already normalized it", () => {
		expect(
			mediaStorageKey("/_emdash/api/media/file/2026/07/mein foto.jpg"),
		).toBe("2026/07/mein foto.jpg");
	});

	it("does not decode reserved escapes Astro leaves intact", () => {
		expect(
			mediaStorageKey("/_emdash/api/media/file/2026%2F07%2Fphoto.jpg"),
		).toBe("2026%2F07%2Fphoto.jpg");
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

describe("imageMediaStorageKey", () => {
	it("extracts a key from a relative href", () => {
		expect(imageMediaStorageKey("/_emdash/api/media/file/secret.jpg")).toBe(
			"secret.jpg",
		);
	});

	it("extracts a key from an absolute href", () => {
		expect(
			imageMediaStorageKey("http://localhost:4321/_emdash/api/media/file/secret.jpg"),
		).toBe("secret.jpg");
	});

	it("ignores hrefs outside the media file route", () => {
		expect(imageMediaStorageKey("/images/logo.png")).toBeNull();
		expect(imageMediaStorageKey(null)).toBeNull();
	});
});
