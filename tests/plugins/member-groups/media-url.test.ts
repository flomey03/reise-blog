import { describe, expect, it } from "vitest";
import {
	findMediaRequest,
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

describe("findMediaRequest", () => {
	it("recognises the file route", () => {
		expect(
			findMediaRequest(new URL("http://localhost/_emdash/api/media/file/photo.jpg")),
		).toEqual({ kind: "file", storageKey: "photo.jpg" });
	});

	it("recognises the image endpoint", () => {
		expect(
			findMediaRequest(
				new URL("http://localhost/_image?href=/_emdash/api/media/file/photo.jpg&w=200"),
			),
		).toEqual({ kind: "image", storageKey: "photo.jpg" });
	});

	it("ignores image requests for non-media sources", () => {
		expect(findMediaRequest(new URL("http://localhost/_image?href=/images/logo.png"))).toBeNull();
	});

	it("keeps a broken file key as a media request so it can be answered 404", () => {
		expect(
			findMediaRequest(new URL("http://localhost/_emdash/api/media/file/%E0%A4%A")),
		).toEqual({ kind: "file", storageKey: null });
	});
});
