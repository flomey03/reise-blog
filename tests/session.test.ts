import { afterEach, describe, expect, it, vi } from "vitest";
import { startMemberSession } from "../src/lib/server/session";

const REMEMBER_MAX_AGE = 60 * 60 * 24 * 30;

function makeContext(cookieName: string) {
	const outgoing = new Map<string, string>();
	const set = vi.fn((name: string, value: string, _options?: Record<string, unknown>) => {
		outgoing.set(name, value);
	});
	const get = vi.fn((name: string) => {
		const value = outgoing.get(name);
		return value === undefined ? undefined : { value };
	});

	// Mirrors Astro: session.set() queues the session cookie immediately,
	// and cookies.get() reads queued values before request cookies.
	const session = {
		set: vi.fn(() => {
			set(cookieName, "session-id");
		}),
	};

	return {
		context: { cookies: { get, set }, session } as any,
		set,
	};
}

afterEach(() => {
	vi.unstubAllEnvs();
});

describe("startMemberSession", () => {
	it("persists the production __Host-astro-session cookie for 30 days", () => {
		vi.stubEnv("PROD", true);
		const { context, set } = makeContext("__Host-astro-session");

		startMemberSession(context, "reader-1", { remember: true });

		expect(set).toHaveBeenCalledWith(
			"__Host-astro-session",
			"session-id",
			expect.objectContaining({
				maxAge: REMEMBER_MAX_AGE,
				path: "/",
				sameSite: "lax",
				secure: true,
				httpOnly: true,
			}),
		);
	});

	it("still persists the development astro-session cookie", () => {
		vi.stubEnv("PROD", false);
		const { context, set } = makeContext("astro-session");

		startMemberSession(context, "reader-1", { remember: true });

		expect(set).toHaveBeenCalledWith(
			"astro-session",
			"session-id",
			expect.objectContaining({
				maxAge: REMEMBER_MAX_AGE,
				path: "/",
				sameSite: "lax",
				secure: false,
				httpOnly: true,
			}),
		);
	});

	it("leaves the cookie session-only without remember", () => {
		vi.stubEnv("PROD", true);
		const { context, set } = makeContext("__Host-astro-session");

		startMemberSession(context, "reader-1", { remember: false });

		expect(set).toHaveBeenCalledTimes(1);
		expect(set).not.toHaveBeenCalledWith(
			"__Host-astro-session",
			"session-id",
			expect.objectContaining({ maxAge: expect.any(Number) }),
		);
	});
});
