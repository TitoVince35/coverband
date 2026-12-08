import type { ActivityAction, ActivityTarget } from "@coverband/shared";
import { and, count, desc, eq, type SQL, sql } from "drizzle-orm";
import type { Db } from "../../core/db/client";
import { activity, users } from "../../core/db/schema";
import { bandOf } from "../bands/service";

/** How many entries the band journal shows. */
export const JOURNAL_SIZE = 10;
/** How many entries a song's history shows (#286). */
export const SONG_HISTORY_SIZE = 50;

/** A song's history (#286): its latest events, newest first, as the band journal tells them. */
export function songHistory(
  db: Db,
  bandId: string,
  songId: string,
  sources: readonly JournalSource[],
) {
  return bandJournal(db, bandId, sources, SONG_HISTORY_SIZE, { type: "song", id: songId });
}

/**
 * What an entry may add for its sentence, besides who did what and when: a song's current title
 * (null once deleted), a song's new status, a band's new genre (null: removed). A new kind of
 * detail is added here, and its sentence in the web app.
 */
export type JournalDetails = {
  song?: string | null;
  /** A setlist's current title (null once deleted). */
  setlist?: string | null;
  /** A gig's current title, else its venue's name (null once deleted), and its date. */
  gig?: string | null;
  gigDate?: string | null;
  status?: string | null;
  genre?: string | null;
  /** The member made band leader's current display name (null once deleted), #384. */
  member?: string | null;
  /** The role an admin gave a member (#385), or an invitation's (#386). */
  role?: string | null;
  /** A logo change: removed, or anything else (added, replaced, another background). */
  logo?: "changed" | "removed";
};

/** An event of the journal, as a source sees it. */
export type JournalEvent = {
  id: string;
  action: ActivityAction;
  targetId: string;
  data: Record<string, unknown> | null;
};

/**
 * A module's part of the journal: the details of the events about its targets (songs for the
 * songs module), by event id. Only what a sentence needs: never ids of other rows or emails.
 */
export type JournalSource = {
  target: ActivityTarget;
  details(db: Db, events: readonly JournalEvent[]): Promise<Map<string, JournalDetails>>;
};

/**
 * A band's latest activity, newest first, for its journal: what happened, when, and who did it
 * (their current display name; null once their account is deleted), with the details the
 * sources give. Only band events.
 */
export async function bandJournal(
  db: Db,
  bandId: string,
  sources: readonly JournalSource[],
  limit = JOURNAL_SIZE,
  target?: { type: ActivityTarget; id: string },
) {
  const rows = await db
    .select({
      id: activity.id,
      action: activity.action,
      createdAt: activity.createdAt,
      actorName: users.name,
      targetType: activity.targetType,
      targetId: activity.targetId,
      data: activity.data,
    })
    .from(activity)
    .leftJoin(users, eq(users.id, activity.actorId))
    .where(
      and(
        eq(activity.bandId, bandId),
        // One song's history (#286): only its own events, its documents' included.
        target && eq(activity.targetType, target.type),
        target && eq(activity.targetId, target.id),
        // The founder joins by creating the band: "created the band" says it already (#386:
        // another band leader's join shows).
        sql`not (${activity.action} = 'member.joined' and coalesce(${activity.data}->>'founder', '') = 'true')`,
      ),
    )
    .orderBy(desc(activity.createdAt), desc(activity.id))
    .limit(limit);

  const details = new Map<string, JournalDetails>();
  for (const source of sources) {
    const events = rows.filter((row) => row.targetType === source.target);
    if (events.length === 0) continue;
    for (const [id, found] of await source.details(db, events)) details.set(id, found);
  }
  return rows.map(({ targetType, targetId, data: _, ...entry }) => ({
    ...entry,
    target: pageTarget(targetType, targetId),
    ...details.get(entry.id),
  }));
}

/** The admin console's kinds of events (#374), by the start of their action's code. */
export const ACTIVITY_KINDS = {
  songs: ["song."],
  setlists: ["setlist."],
  gigs: ["gig.", "venue.", "band_contact."],
  members: ["member.", "invitation.", "band."],
  account: ["user.", "contact.", "notification."],
} as const;

export type ActivityKind = keyof typeof ACTIVITY_KINDS;

/** A page of the admin console's activity feed (#374), filtered by band, by user and by kind. */
export type ActivityFeedQuery = {
  page: number;
  perPage: number;
  bandId?: string | undefined;
  actorId?: string | undefined;
  kind?: ActivityKind | undefined;
};

/**
 * Every band's activity and the account events, newest first, for the admin console (#374):
 * the band journal's entries plus their band (null outside one) and who did it (their id, for
 * filtering by them). Left out: notes being read (the notes' "Read by" counts them) and a band
 * leader joining the band they create (`founder`, #386).
 */
export async function activityFeed(
  db: Db,
  sources: readonly JournalSource[],
  query: ActivityFeedQuery,
) {
  const conditions: (SQL | undefined)[] = [
    sql`${activity.action} <> 'notification.read'`,
    sql`not (${activity.action} = 'member.joined' and coalesce(${activity.data}->>'founder', '') = 'true')`,
  ];
  if (query.bandId) conditions.push(eq(activity.bandId, query.bandId));
  if (query.actorId) conditions.push(eq(activity.actorId, query.actorId));
  if (query.kind) {
    const prefixes = ACTIVITY_KINDS[query.kind].map(
      (prefix) => sql`${activity.action} like ${`${prefix}%`}`,
    );
    conditions.push(sql`(${sql.join(prefixes, sql` or `)})`);
  }
  const where = and(...conditions);
  const [rows, [total]] = await Promise.all([
    db
      .select({
        id: activity.id,
        action: activity.action,
        createdAt: activity.createdAt,
        actorId: activity.actorId,
        actorName: users.name,
        bandId: activity.bandId,
        targetType: activity.targetType,
        targetId: activity.targetId,
        data: activity.data,
      })
      .from(activity)
      .leftJoin(users, eq(users.id, activity.actorId))
      .where(where)
      .orderBy(desc(activity.createdAt), desc(activity.id))
      .limit(query.perPage)
      .offset((query.page - 1) * query.perPage),
    db.select({ count: count() }).from(activity).where(where),
  ]);
  const details = new Map<string, JournalDetails>();
  for (const source of sources) {
    const events = rows.filter((row) => row.targetType === source.target);
    if (events.length === 0) continue;
    for (const [id, found] of await source.details(db, events)) details.set(id, found);
  }
  const names = new Map<string, string>();
  for (const bandId of new Set(rows.map((row) => row.bandId))) {
    if (bandId) names.set(bandId, (await bandOf(db, bandId))?.name ?? "");
  }
  const data = rows.map(({ targetType, targetId, data: _, bandId, ...entry }) => ({
    ...entry,
    band: bandId ? { id: bandId, name: names.get(bandId) ?? "" } : null,
    target: pageTarget(targetType, targetId),
    ...details.get(entry.id),
  }));
  return { data, total: total?.count ?? 0 };
}

/** A target the web app has a page for (#285): the journal links to it. */
type PageTarget = { type: "song" | "setlist" | "gig"; id: string };

/** An entry's target when it has a page, else null: never another kind's id (users, invitations). */
function pageTarget(type: ActivityTarget, id: string): PageTarget | null {
  return type === "song" || type === "setlist" || type === "gig" ? { type, id } : null;
}
