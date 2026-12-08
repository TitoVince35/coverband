import { type BandLogo, type BandRole, type Instrument, slugify } from "@coverband/shared";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  ne,
  notExists,
  type SQL,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { recordActivity } from "../../core/activity/record";
import type { Db, Tx } from "../../core/db/client";
import { isUniqueViolation } from "../../core/db/pg-errors";
import { activity, bandMembers, bands, users } from "../../core/db/schema";
import { AppError } from "../../core/errors";
import { instrumentsByBand, writeInstruments } from "../instruments/service";
import { logoOf, ownLogoKey } from "./logo";

export type Band = typeof bands.$inferSelect;

/** The storage key of the band's full-size logo (for print, brief 030), or null. */
export function bandLogoKey(band: Pick<Band, "id" | "logoKey">): string | null {
  return ownLogoKey(band.id, band.logoKey);
}

/** A user's bands by name, with their role and their instruments in each, suspended ones too. */
export async function bandsOf(db: Db, userId: string) {
  const rows = await db
    .select({
      name: bands.name,
      slug: bands.slug,
      genre: bands.genre,
      role: bandMembers.role,
      bandId: bands.id,
      logoKey: bands.logoKey,
      logoThumbnailKey: bands.logoThumbnailKey,
      disabledAt: bands.disabledAt,
    })
    .from(bandMembers)
    .innerJoin(bands, eq(bands.id, bandMembers.bandId))
    .where(eq(bandMembers.userId, userId))
    .orderBy(asc(bands.name));
  const instruments = await instrumentsByBand(db, userId);
  return rows.map(({ bandId, logoKey, logoThumbnailKey, disabledAt, ...band }) => ({
    ...band,
    // Suspended by an admin (#248): its pages only say so.
    suspended: disabledAt !== null,
    logo: logoOf({ id: bandId, slug: band.slug, logoKey, logoThumbnailKey }),
    instruments: instruments.get(bandId) ?? [],
  }));
}

/** The band of this slug and the user's role in it; null when they aren't a member (or no band). */
export async function membershipOf(
  db: Db,
  slug: string,
  userId: string,
): Promise<{ band: Band; role: BandRole } | null> {
  const [row] = await db
    .select({ band: bands, role: bandMembers.role })
    .from(bands)
    .innerJoin(bandMembers, and(eq(bandMembers.bandId, bands.id), eq(bandMembers.userId, userId)))
    .where(eq(bands.slug, slug));
  return row ?? null;
}

/** Whether two users are members of a same band. */
export async function shareABand(db: Db, userId: string, otherId: string) {
  const theirs = alias(bandMembers, "theirs");
  const [shared] = await db
    .select({ bandId: bandMembers.bandId })
    .from(bandMembers)
    .innerJoin(theirs, and(eq(theirs.bandId, bandMembers.bandId), eq(theirs.userId, otherId)))
    .where(eq(bandMembers.userId, userId))
    .limit(1);
  return shared !== undefined;
}

export class BandNameTakenError extends AppError {
  constructor() {
    super("band_name_taken", "Band name already taken");
  }
}

/** Band names are unique regardless of case. */
export async function isBandNameAvailable(db: Db | Tx, name: string) {
  const [taken] = await db
    .select({ id: bands.id })
    .from(bands)
    .where(eq(sql`lower(${bands.name})`, name.trim().toLowerCase()));
  return taken === undefined;
}

/** The slug itself if free, else slug-2, slug-3... (two names can give the same slug). */
async function freeSlug(tx: Tx, base: string): Promise<string> {
  const rows = await tx
    .select({ slug: bands.slug })
    .from(bands)
    .where(sql`${bands.slug} = ${base} or ${bands.slug} like ${`${base}-%`}`);
  const used = new Set(rows.map((row) => row.slug));
  let slug = base;
  for (let n = 2; used.has(slug); n++) {
    slug = `${base}-${n}`;
  }
  return slug;
}

/** A band leader creates their band (its leader membership is added by addMember). */
export async function createBand(
  tx: Tx,
  input: { name: string; genre?: string | undefined },
  actorId: string,
): Promise<{ id: string; slug: string }> {
  const name = input.name.trim();
  if (!(await isBandNameAvailable(tx, name))) throw new BandNameTakenError();
  let band: { id: string; slug: string } | undefined;
  try {
    [band] = await tx
      .insert(bands)
      .values({ name, slug: await freeSlug(tx, slugify(name)), genre: input.genre?.trim() || null })
      .returning({ id: bands.id, slug: bands.slug });
  } catch (error) {
    // Two people choosing the same name at the same moment: the unique index decides.
    throw isUniqueViolation(error, "bands_name_lower_unique") ? new BandNameTakenError() : error;
  }
  if (!band) throw new Error("Band insert returned nothing");
  await recordActivity(tx, {
    action: "band.created",
    bandId: band.id,
    actorId,
    target: { type: "band", id: band.id },
  });
  return band;
}

/** A band's name and slug, or null when there's none. */
export async function bandOf(db: Db | Tx, id: string) {
  const [band] = await db
    .select({ name: bands.name, slug: bands.slug })
    .from(bands)
    .where(eq(bands.id, id));
  return band ?? null;
}

/** Whether the band has a member with this email. */
export async function hasMemberWithEmail(db: Db | Tx, bandId: string, email: string) {
  const [member] = await db
    .select({ userId: bandMembers.userId })
    .from(bandMembers)
    .innerJoin(users, eq(users.id, bandMembers.userId))
    .where(and(eq(bandMembers.bandId, bandId), eq(users.email, email)));
  return member !== undefined;
}

/** How many bands there are, and how many were created since `since` (the admin console). */
export async function countBands(db: Db, since: Date) {
  const [row] = await db
    .select({
      total: count(),
      since: count(sql`case when ${gte(bands.createdAt, since)} then 1 end`),
    })
    .from(bands);
  return { total: row?.total ?? 0, since: row?.since ?? 0 };
}

/** How the admin console sorts bands (#247). */
export const ADMIN_BAND_SORTS = ["name", "createdAt", "members", "lastActivity"] as const;
export type AdminBandSort = (typeof ADMIN_BAND_SORTS)[number];

/** A page of the admin console's band list: `q` searches the name (case-insensitive). */
export type AdminBandQuery = {
  page: number;
  perPage: number;
  sort: AdminBandSort;
  order: "asc" | "desc";
  q?: string | undefined;
  /** Only the bands with no activity since this date (none at all included): "quiet" ones. */
  quietSince?: Date | undefined;
};

/** `%` and `_` typed in a search are matched as themselves. */
const likePattern = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** When a band last did something: its latest activity row (#371), null if none. */
// Columns written with their table: in a select's field, Drizzle names them alone, and "id" would
// then be the activity's.
export const bandLastActivity =
  sql<Date | null>`(select max(${activity}.${sql.identifier("created_at")}) from ${activity} where ${activity}.${sql.identifier("band_id")} = ${bands}.${sql.identifier("id")})`.mapWith(
    (value: string | Date | null) => (value === null ? null : new Date(value)),
  );

/**
 * A page of bands for the admin console (#247), with their member count, band leaders (there
 * can be several) and last activity (#371), and the total matching the search and filter. Ties
 * keep one order (the id); bands with no activity sort last either way.
 */
export async function adminBandPage(db: Db, query: AdminBandQuery) {
  const conditions: (SQL | undefined)[] = [];
  if (query.q) conditions.push(ilike(bands.name, likePattern(query.q)));
  if (query.quietSince) {
    conditions.push(
      sql`coalesce(${bandLastActivity}, '-infinity'::timestamptz) < ${query.quietSince.toISOString()}::timestamptz`,
    );
  }
  const where = and(...conditions);
  const members =
    sql<number>`(select count(*) from ${bandMembers} where ${bandMembers.bandId} = ${bands.id})`.mapWith(
      Number,
    );
  const sortColumn = {
    name: sql`lower(${bands.name})`,
    createdAt: bands.createdAt,
    members,
    lastActivity: bandLastActivity,
  }[query.sort];
  const direction = query.order === "desc" ? desc : asc;
  const order =
    query.sort === "lastActivity"
      ? sql`${sortColumn} ${sql.raw(query.order === "desc" ? "desc" : "asc")} nulls last`
      : direction(sortColumn);
  const [rows, [total]] = await Promise.all([
    db
      .select({
        id: bands.id,
        name: bands.name,
        slug: bands.slug,
        genre: bands.genre,
        createdAt: bands.createdAt,
        disabledAt: bands.disabledAt,
        members,
        lastActivityAt: bandLastActivity,
      })
      .from(bands)
      .where(where)
      .orderBy(order, asc(bands.id))
      .limit(query.perPage)
      .offset((query.page - 1) * query.perPage),
    db.select({ count: count() }).from(bands).where(where),
  ]);
  const leaders = rows.length
    ? await db
        .select({ bandId: bandMembers.bandId, id: users.id, name: users.name })
        .from(bandMembers)
        .innerJoin(users, eq(users.id, bandMembers.userId))
        .where(
          and(
            inArray(
              bandMembers.bandId,
              rows.map((row) => row.id),
            ),
            eq(bandMembers.role, "leader"),
          ),
        )
        .orderBy(asc(bandMembers.joinedAt))
    : [];
  return {
    data: rows.map((row) => ({
      ...row,
      leaders: leaders.filter((l) => l.bandId === row.id).map(({ bandId: _, ...l }) => l),
    })),
    total: total?.count ?? 0,
  };
}

/** One band as the admin console shows it (#247), by id; undefined when there's none. */
export async function adminBandOf(db: Db, id: string) {
  const [band] = await db
    .select({
      id: bands.id,
      name: bands.name,
      slug: bands.slug,
      genre: bands.genre,
      createdAt: bands.createdAt,
      disabledAt: bands.disabledAt,
    })
    .from(bands)
    .where(eq(bands.id, id));
  return band;
}

export class BandNotDisabledError extends AppError {
  constructor() {
    super("band_not_disabled", "Disable the band before deleting it");
  }
}

export class BandNameMismatchError extends AppError {
  constructor() {
    super("band_name_mismatch", "The name typed isn't the band's");
  }
}

const bandNotFound = () => new AppError("not_found", "Band not found");

/**
 * An admin suspends a band (#248), or makes it active again: its members then see only that it's
 * suspended. Recorded as `band.disabled` / `band.enabled`; doing it twice changes nothing.
 */
export async function setBandDisabled(db: Db, id: string, disabled: boolean, actorId: string) {
  await db.transaction(async (tx) => {
    const [band] = await tx
      .select({ disabledAt: bands.disabledAt })
      .from(bands)
      .where(eq(bands.id, id))
      .for("update");
    if (!band) throw bandNotFound();
    if ((band.disabledAt !== null) === disabled) return;
    await tx
      .update(bands)
      .set({ disabledAt: disabled ? new Date() : null })
      .where(eq(bands.id, id));
    await recordActivity(tx, {
      action: disabled ? "band.disabled" : "band.enabled",
      bandId: id,
      actorId,
      target: { type: "band", id },
    });
  });
}

/**
 * Deletes a disabled band (#248) for good, in the caller's transaction, once `name` is typed as
 * it is (spaces around ignored): its rows go with it (cascade), its journal too. Returns its logo's
 * storage keys, for the caller to delete once committed. `band.deleted` is recorded outside the
 * band (it's gone), with no name.
 */
export async function deleteDisabledBand(tx: Tx, id: string, name: string, actorId: string) {
  const [band] = await tx.select().from(bands).where(eq(bands.id, id)).for("update");
  if (!band) throw bandNotFound();
  if (!band.disabledAt) throw new BandNotDisabledError();
  if (name.trim() !== band.name) throw new BandNameMismatchError();
  await tx.delete(bands).where(eq(bands.id, id));
  await recordActivity(tx, {
    action: "band.deleted",
    bandId: null,
    actorId,
    target: { type: "band", id },
  });
  return [band.logoKey, band.logoThumbnailKey].filter((key): key is string => key !== null);
}

/** The bands of some users, by band name, with their role in each, by user id (#249). */
export async function membershipsOfUsers(db: Db, userIds: readonly string[]) {
  const byUser = new Map<string, { id: string; name: string; slug: string; role: BandRole }[]>(
    userIds.map((id) => [id, []]),
  );
  if (userIds.length === 0) return byUser;
  const rows = await db
    .select({
      userId: bandMembers.userId,
      id: bands.id,
      name: bands.name,
      slug: bands.slug,
      role: bandMembers.role,
    })
    .from(bandMembers)
    .innerJoin(bands, eq(bands.id, bandMembers.bandId))
    .where(inArray(bandMembers.userId, [...userIds]))
    .orderBy(asc(sql`lower(${bands.name})`));
  for (const { userId, ...band } of rows) byUser.get(userId)?.push(band);
  return byUser;
}

/** Every user with at least one band, as a subquery (the admin console's "no band" filter). */
export function bandMemberIds(db: Db) {
  return db.selectDistinct({ userId: bandMembers.userId }).from(bandMembers);
}

/** The bands this user leads alone (no other band leader): deleting them would orphan them. */
export async function bandsLedAlone(db: Db | Tx, userId: string) {
  const others = alias(bandMembers, "others");
  return db
    .select({ id: bands.id, name: bands.name })
    .from(bandMembers)
    .innerJoin(bands, eq(bands.id, bandMembers.bandId))
    .where(
      and(
        eq(bandMembers.userId, userId),
        eq(bandMembers.role, "leader"),
        notExists(
          db
            .select({ userId: others.userId })
            .from(others)
            .where(
              and(
                eq(others.bandId, bandMembers.bandId),
                eq(others.role, "leader"),
                ne(others.userId, userId),
              ),
            ),
        ),
      ),
    );
}

/** A band's members by join date: their names, role and avatar key (`users.image`). */
export function membersOf(db: Db, bandId: string) {
  return db
    .select({
      userId: users.id,
      name: users.name,
      firstName: users.firstName,
      lastName: users.lastName,
      nickname: users.nickname,
      role: bandMembers.role,
      joinedAt: bandMembers.joinedAt,
      image: users.image,
    })
    .from(bandMembers)
    .innerJoin(users, eq(users.id, bandMembers.userId))
    .where(eq(bandMembers.bandId, bandId))
    .orderBy(asc(bandMembers.joinedAt));
}

/**
 * Someone joins a band (accepting an invitation), with their instruments in it. `founder`: the
 * band leader who just created it; the journals leave their join out ("created the band").
 */
export async function addMember(
  tx: Tx,
  member: { bandId: string; userId: string; role: BandRole; founder?: boolean },
  instruments: readonly Instrument[],
  invitationId: string,
) {
  const { bandId, userId, role, founder = false } = member;
  const [existing] = await tx
    .select({ userId: bandMembers.userId })
    .from(bandMembers)
    .where(and(eq(bandMembers.bandId, bandId), eq(bandMembers.userId, userId)));
  if (existing) throw new AppError("already_member", "Already a member of this band");
  await tx.insert(bandMembers).values({ bandId, userId, role });
  await writeInstruments(tx, { bandId, userId }, instruments);
  await recordActivity(tx, {
    action: "member.joined",
    bandId,
    actorId: userId,
    target: { type: "user", id: userId },
    data: { role, invitationId, ...(founder ? { founder: true } : {}) },
  });
}

export class LastBandLeaderError extends AppError {
  constructor() {
    super("last_band_leader", "A band keeps at least one band leader");
  }
}

/** Who changes a role: one of the band's leaders (#384), or an admin (#385). */
export type RoleChanger = { id: string; admin?: boolean };

/**
 * Changes a member's role. A band leader promotes a musician, or steps down themselves (#384);
 * an admin changes anyone's (#385). A band always keeps a band leader: its memberships are
 * locked first, so two leaders stepping down at once can't both succeed. The same role again
 * changes nothing and records nothing.
 */
export function setMemberRole(
  db: Db,
  change: { bandId: string; userId: string; role: BandRole },
  actor: RoleChanger,
): Promise<{ role: BandRole }> {
  const { bandId, userId, role } = change;
  return db.transaction(async (tx) => {
    const members = await tx
      .select({ userId: bandMembers.userId, role: bandMembers.role })
      .from(bandMembers)
      .where(eq(bandMembers.bandId, bandId))
      .for("update");
    const member = members.find((row) => row.userId === userId);
    if (!member) throw new AppError("not_found", "Member not found");
    if (!actor.admin && role === "musician" && userId !== actor.id) {
      throw new AppError("forbidden", "A band leader steps down only themselves");
    }
    if (member.role === role) return { role };
    if (
      role === "musician" &&
      !members.some((row) => row.userId !== userId && row.role === "leader")
    ) {
      throw new LastBandLeaderError();
    }
    await tx
      .update(bandMembers)
      .set({ role })
      .where(and(eq(bandMembers.bandId, bandId), eq(bandMembers.userId, userId)));
    await recordActivity(tx, {
      action: actor.admin
        ? "member.role_changed"
        : role === "leader"
          ? "member.promoted"
          : "member.stepped_down",
      bandId,
      actorId: actor.id,
      target: { type: "user", id: userId },
      data: { role },
    });
    return { role };
  });
}

/** Changes a band's genre. The name (and so the URL) never changes: choose it carefully. */
export function updateBandGenre(
  db: Db,
  id: string,
  genre: string | null,
  actorId: string,
): Promise<{ name: string; slug: string; genre: string | null; logo: BandLogo | null }> {
  return db.transaction(async (tx) => {
    const [band] = await tx
      .update(bands)
      .set({ genre: genre?.trim() || null })
      .where(eq(bands.id, id))
      .returning();
    if (!band) throw new Error("Band update returned nothing");
    await recordActivity(tx, {
      action: "band.genre_changed",
      bandId: id,
      actorId,
      target: { type: "band", id },
      data: { genre: band.genre },
    });
    return { name: band.name, slug: band.slug, genre: band.genre, logo: logoOf(band) };
  });
}

/**
 * Whether a user leads a band, any band (#373), as an SQL condition: `userId` is an SQL
 * expression (a column, or a parameter cast to uuid).
 */
export const leadsABand = (userId: SQL) =>
  sql`exists (select 1 from ${bandMembers} where ${bandMembers}.${sql.identifier("user_id")} = ${userId} and ${bandMembers}.${sql.identifier("role")} = 'leader')`;

/** Whether a user is a member of a band (#373), as an SQL condition on SQL expressions. */
export const memberOfBand = (userId: SQL, bandId: SQL) =>
  sql`exists (select 1 from ${bandMembers} where ${bandMembers}.${sql.identifier("user_id")} = ${userId} and ${bandMembers}.${sql.identifier("band_id")} = ${bandId})`;
