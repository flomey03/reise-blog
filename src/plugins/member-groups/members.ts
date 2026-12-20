import { getTaxonomyTerms } from "emdash";
import { hashPrefixedToken } from "@emdash-cms/auth";
import { withEmDashRuntime } from "emdash/middleware";
import { MEMBER_GROUP_TAXONOMY, parseGroups, type Viewer } from "./access";

/**
 * Member records and their assigned groups. Groups live in `users.data.groups`,
 * which the runtime exposes only through raw database access.
 */
export interface Member {
	id: string;
	email: string;
	name: string | null;
	role: number;
	groups: string[];
}

/** Build the access viewer from the columns the users table stores. */
export function viewerFromUserRow(row: {
	role: number;
	data: string | null;
}): Viewer {
	return { role: row.role, groups: parseGroups(readData(row.data).groups) };
}

/** Load a member's access viewer by user id. Returns null for unknown ids. */
export async function findViewerByUserId(userId: string): Promise<Viewer | null> {
	return withEmDashRuntime(async ({ db }) => {
		const row = await db
			.selectFrom("users")
			.select(["role", "data"])
			.where("id", "=", userId)
			.executeTakeFirst();
		return row ? viewerFromUserRow(row) : null;
	});
}

interface ViewerRow {
	role: number;
	data: string | null;
	disabled: number | boolean | null;
}

function activeViewerRow(row: ViewerRow | undefined): Viewer | null {
	if (!row || row.disabled) return null;
	return viewerFromUserRow(row);
}

function bearerTokenValue(request: Request): string | null {
	const header = request.headers.get("Authorization");
	if (!header?.startsWith("Bearer ")) return null;
	const token = header.slice(7).trim();
	return token.length > 0 ? token : null;
}

async function findViewerByApiTokenHash(hash: string): Promise<Viewer | null> {
	return withEmDashRuntime(async ({ db }) => {
		const row = (await db
			.selectFrom("_emdash_api_tokens as token")
			.innerJoin("users as user", "user.id", "token.user_id")
			.select(["user.role as role", "user.data as data", "user.disabled as disabled", "token.expires_at as expires_at"])
			.where("token.token_hash", "=", hash)
			.executeTakeFirst()) as (ViewerRow & { expires_at: string | null }) | undefined;
		if (!row) return null;
		if (row.expires_at && new Date(row.expires_at) < new Date()) return null;
		return activeViewerRow(row);
	});
}

async function findViewerByOAuthTokenHash(hash: string): Promise<Viewer | null> {
	return withEmDashRuntime(async ({ db }) => {
		const row = (await db
			.selectFrom("_emdash_oauth_tokens as token")
			.innerJoin("users as user", "user.id", "token.user_id")
			.select(["user.role as role", "user.data as data", "user.disabled as disabled", "token.expires_at as expires_at"])
			.where("token.token_hash", "=", hash)
			.where("token.token_type", "=", "access")
			.executeTakeFirst()) as (ViewerRow & { expires_at: string }) | undefined;
		if (!row) return null;
		if (new Date(row.expires_at) < new Date()) return null;
		return activeViewerRow(row);
	});
}

/**
 * Resolve the viewer for a bearer token (ec_pat_/ec_oat_). This is used for
 * API/OAuth clients like Dashing whose requests carry no session cookie.
 */
export async function findViewerByBearerToken(token: string): Promise<Viewer | null> {
	if (token.startsWith("ec_pat_")) return findViewerByApiTokenHash(hashPrefixedToken(token));
	if (token.startsWith("ec_oat_")) return findViewerByOAuthTokenHash(hashPrefixedToken(token));
	return null;
}

const DEFAULT_SESSION_COOKIE = "astro-session";
const HOST_SESSION_COOKIE = `__Host-${DEFAULT_SESSION_COOKIE}`;

type CookieJar = {
	get(name: string): { value?: string } | undefined;
	set(
		name: string,
		value: string,
		options: {
			path: string;
			secure: boolean;
			httpOnly: boolean;
			sameSite: "strict" | "lax" | "none" | boolean;
		},
	): void;
};

function adoptLegacySessionCookie(cookies: CookieJar | undefined): void {
	if (!cookies?.get || !cookies.set) return;
	if (cookies.get(HOST_SESSION_COOKIE)?.value) return;
	const legacy = cookies.get(DEFAULT_SESSION_COOKIE)?.value;
	if (!legacy) return;
	cookies.set(HOST_SESSION_COOKIE, legacy, {
		path: "/",
		secure: true,
		httpOnly: true,
		sameSite: "lax",
	});
}

interface ViewerContext {
	request: Request;
	cookies?: CookieJar;
	session?: { get(key: "user"): Promise<{ id: string } | undefined> };
}

async function findViewerFromSession(context: ViewerContext): Promise<Viewer | null> {
	adoptLegacySessionCookie(context.cookies);
	const sessionUser = await context.session?.get("user");
	if (!sessionUser?.id) return null;
	return findViewerByUserId(sessionUser.id);
}

async function findViewerFromBearerToken(request: Request): Promise<Viewer | null> {
	const token = bearerTokenValue(request);
	if (!token) return null;
	return findViewerByBearerToken(token);
}

/**
 * One viewer interface for every auth source. Session and bearer are both
 * accepted so browser sessions, legacy-renamed cookies, and OAuth clients
 * (Dashing) all resolve to the same Viewer shape.
 */
export async function resolveViewer(context: ViewerContext): Promise<Viewer | null> {
	return (await findViewerFromSession(context)) ?? (await findViewerFromBearerToken(context.request));
}

export interface GroupOption {
	slug: string;
	label: string;
}

export async function listMembers(): Promise<Member[]> {
	return withEmDashRuntime(async ({ db }) => {
		const rows = await db
			.selectFrom("users")
			.select(["id", "email", "name", "role", "data"])
			.orderBy("created_at", "asc")
			.execute();
		return rows.map((row) => ({
			id: row.id,
			email: row.email,
			name: row.name,
			...viewerFromUserRow(row),
		}));
	});
}

/** The member-group terms, for the admin checkboxes. */
export async function listGroups(): Promise<GroupOption[]> {
	return withEmDashRuntime(async () => {
		const terms = await getTaxonomyTerms(MEMBER_GROUP_TAXONOMY);
		return terms.map((term) => ({ slug: term.slug, label: term.label }));
	});
}

/** Replace a member's group list. Returns false when the user is gone. */
export async function setMemberGroups(
	userId: string,
	groups: string[],
): Promise<boolean> {
	return withEmDashRuntime(async ({ db }) => {
		const row = await db
			.selectFrom("users")
			.select(["data"])
			.where("id", "=", userId)
			.executeTakeFirst();
		if (!row) return false;
		const data = { ...readData(row.data), groups };
		await db
			.updateTable("users")
			.set({ data: JSON.stringify(data) })
			.where("id", "=", userId)
			.execute();
		return true;
	});
}

function readData(raw: string | null): Record<string, unknown> {
	if (!raw) return {};
	try {
		const parsed = JSON.parse(raw);
		return parsed && typeof parsed === "object" && !Array.isArray(parsed)
			? (parsed as Record<string, unknown>)
			: {};
	} catch {
		return {};
	}
}
