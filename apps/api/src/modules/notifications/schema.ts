import {
  type Language,
  NOTE_AUDIENCES,
  NOTIFICATION_KINDS,
  NOTIFICATION_SENDERS,
} from "@coverband/shared";
import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "../../adapters/auth-schema";
import { bands } from "../bands/schema";

export const notificationKind = pgEnum("notification_kind", NOTIFICATION_KINDS);

export const notificationSender = pgEnum("notification_sender", NOTIFICATION_SENDERS);

export const noteAudience = pgEnum("note_audience", NOTE_AUDIENCES);

/**
 * Notifications (#260, brief 025). An `admin-modal` note goes to the users of its audience (#373:
 * everyone, band leaders, or one band's members) whose account existed when it was sent; the app
 * shows it until they read it.
 */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid().defaultRandom().primaryKey(),
    kind: notificationKind().notNull(),
    sender: notificationSender().notNull(),
    // Plain text, as typed (one language).
    text: text().notNull(),
    // The admin who sent it. Kept as null when the account is deleted.
    sentById: uuid().references(() => users.id, { onDelete: "set null" }),
    sentAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    // Who it's for (#373); a band's note goes with its band.
    audience: noteAudience().default("all").notNull(),
    bandId: uuid().references(() => bands.id, { onDelete: "cascade" }),
  },
  (table) => [
    index().on(table.sentAt),
    check(
      "notifications_band_audience",
      sql`(${table.audience} = 'band') = (${table.bandId} is not null)`,
    ),
  ],
);

/** Who read which notification: once per user, whichever device they read it on. */
export const notificationReads = pgTable(
  "notification_reads",
  {
    notificationId: uuid()
      .notNull()
      .references(() => notifications.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    readAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.notificationId, table.userId] })],
);

/**
 * Devices that accepted push notifications (#261): one row per browser subscription, so a user may
 * have several. The endpoint is the push service's address for that device; `p256dh` and `auth`
 * encrypt what is sent to it. Deleted when the device turns them off, logs out, or the push
 * service says it's gone.
 */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid().defaultRandom().primaryKey(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text().notNull().unique(),
    p256dh: text().notNull(),
    auth: text().notNull(),
    // The app's language on the device when it subscribed (#262): a push's own words use it.
    language: text().$type<Language>().notNull().default("en"),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index().on(table.userId)],
);

/** What happened to a push, per notification and device (#262): sent, failed, or the device gone. */
export const pushDeliveryStatus = pgEnum("push_delivery_status", ["sent", "failed", "gone"]);

/**
 * One row per notification and device it was pushed to (#262): the admin app's counts, and what a
 * later job or queue would work through. The endpoint stays when the device is deleted.
 */
export const pushDeliveries = pgTable(
  "push_deliveries",
  {
    notificationId: uuid()
      .notNull()
      .references(() => notifications.id, { onDelete: "cascade" }),
    endpoint: text().notNull(),
    status: pushDeliveryStatus().notNull(),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.notificationId, table.endpoint] })],
);
