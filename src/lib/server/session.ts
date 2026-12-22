import type { APIContext } from "astro";

/**
 * Starts a member session after the sign-in link was verified.
 *
 * Astro's session cookie options are global: they come from `astro.config.mjs`
 * and are compiled into the manifest at startup. `session.set()` therefore
 * always queues the same cookie, with no way to pass a per-login lifetime.
 *
 * For readers who opt into 30 days we replace that queued cookie here. Astro
 * keeps outgoing cookies in a map keyed by name, so setting the same name again
 * wins. Production builds use `__Host-astro-session`; development uses
 * `astro-session`. Reading both names keeps the 30-day option working in each.
 *
 * Keeping this in one place is the point: the route only decides *who* signs
 * in and *whether* they opted in, not how the cookie is assembled.
 */

/** EmDash renames the cookie in production builds; dev keeps Astro's default. */
const SESSION_COOKIES = ["__Host-astro-session", "astro-session"] as const;
const REMEMBER_MAX_AGE = 60 * 60 * 24 * 30;

export interface StartMemberSessionOptions {
	remember: boolean;
}

export function startMemberSession(
	context: APIContext,
	userId: string,
	{ remember }: StartMemberSessionOptions,
): void {
	context.session?.set("user", { id: userId });

	if (!remember) return;

	for (const name of SESSION_COOKIES) {
		const value = context.cookies.get(name)?.value;
		if (!value) continue;

		context.cookies.set(name, value, {
			maxAge: REMEMBER_MAX_AGE,
			path: "/",
			sameSite: "lax",
			secure: name.startsWith("__Host-") || import.meta.env.PROD,
			httpOnly: true,
		});
		return;
	}
}
