import { inArray } from "drizzle-orm";
import { users } from "../../core/db/schema";
import type { JournalDetails, JournalSource } from "../journal/service";

/**
 * Members in the band journal: the current display name of the member made band leader (#384)
 * or whose role an admin changed (#385, with the new role); null once their account is deleted.
 * Their own events (joining, stepping down) need none.
 */
export const memberJournalSource: JournalSource = {
  target: "user",
  async details(db, events) {
    const named = events.filter(
      (event) => event.action === "member.promoted" || event.action === "member.role_changed",
    );
    if (named.length === 0) return new Map();
    const ids = [...new Set(named.map((event) => event.targetId))];
    const rows = await db
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(inArray(users.id, ids));
    const names = new Map(rows.map((row) => [row.id, row.name]));
    return new Map(
      named.map((event): [string, JournalDetails] => [
        event.id,
        {
          member: names.get(event.targetId) ?? null,
          ...(event.action === "member.role_changed"
            ? { role: typeof event.data?.role === "string" ? event.data.role : null }
            : {}),
        },
      ]),
    );
  },
};
