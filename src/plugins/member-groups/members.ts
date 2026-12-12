import { getTaxonomyTerms } from "emdash";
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
