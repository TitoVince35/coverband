import type { JournalDetails, JournalSource } from "../journal/service";

/** Invitations in the band journal (#386): the role invited, a band leader's by an admin. */
export const invitationJournalSource: JournalSource = {
  target: "invitation",
  async details(_db, events) {
    return new Map(
      events.map((event): [string, JournalDetails] => [
        event.id,
        { role: event.data?.role === "leader" ? "leader" : "musician" },
      ]),
    );
  },
};
