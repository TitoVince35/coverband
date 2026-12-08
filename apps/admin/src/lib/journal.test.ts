import { describe, expect, test } from "bun:test";
import { type JournalEntry, journalSentence } from "./journal";

const entry = (fields: Partial<JournalEntry> & Pick<JournalEntry, "action">): JournalEntry => ({
  id: "1",
  createdAt: "2026-10-30T10:00:00Z",
  actorName: "Lea",
  ...fields,
});

describe("journalSentence", () => {
  test("who did what, with the song's current title", () => {
    expect(journalSentence(entry({ action: "band.created" }))).toBe("Lea created the band");
    expect(journalSentence(entry({ action: "song.added", song: "Zombie" }))).toBe(
      "Lea added “Zombie”",
    );
    expect(
      journalSentence(entry({ action: "song.status_changed", song: "Zombie", status: "ready" })),
    ).toBe("Lea marked “Zombie” as ready");
  });

  test("setlists, gigs and account events (#374)", () => {
    expect(journalSentence(entry({ action: "setlist.created", setlist: "Summer" }))).toBe(
      "Lea created the setlist “Summer”",
    );
    expect(journalSentence(entry({ action: "gig.cancelled", gig: null }))).toBe(
      "Lea cancelled a gig",
    );
    expect(journalSentence(entry({ action: "notification.sent" }))).toBe(
      "Lea sent a note from the team",
    );
    expect(journalSentence(entry({ action: "venue.created" }))).toBe("Lea added a venue");
    expect(journalSentence(entry({ action: "invitation.sent" }), { outsideBand: true })).toBe(
      "Lea invited a band leader",
    );
    expect(journalSentence(entry({ action: "invitation.sent" }))).toBe("Lea invited a musician");
  });

  test("a deleted song, a deleted account", () => {
    expect(journalSentence(entry({ action: "song.deleted", song: null, actorName: null }))).toBe(
      "Someone deleted a song",
    );
  });

  test("the genre and logo say what changed", () => {
    expect(journalSentence(entry({ action: "band.genre_changed", genre: "Rock" }))).toBe(
      "Lea changed the genre to Rock",
    );
    expect(journalSentence(entry({ action: "band.genre_changed", genre: null }))).toBe(
      "Lea removed the genre",
    );
    expect(journalSentence(entry({ action: "band.logo_changed", logo: "removed" }))).toBe(
      "Lea removed the band's logo",
    );
  });

  test("a member made band leader, one stepping down (#384)", () => {
    expect(journalSentence(entry({ action: "member.promoted", member: "Max" }))).toBe(
      "Lea made Max a band leader",
    );
    expect(journalSentence(entry({ action: "member.promoted", member: null }))).toBe(
      "Lea made a member a band leader",
    );
    expect(journalSentence(entry({ action: "member.stepped_down" }))).toBe(
      "Lea stepped down as band leader",
    );
  });

  test("an admin changing a member's role (#385)", () => {
    expect(
      journalSentence(entry({ action: "member.role_changed", member: "Max", role: "leader" })),
    ).toBe("Lea made Max a band leader");
    expect(
      journalSentence(entry({ action: "member.role_changed", member: "Max", role: "musician" })),
    ).toBe("Lea made Max a musician again");
  });

  test("an admin suspending the band, then making it active again (#248)", () => {
    expect(journalSentence(entry({ action: "band.disabled" }))).toBe("Lea suspended the band");
    expect(journalSentence(entry({ action: "band.enabled" }))).toBe(
      "Lea made the band active again",
    );
  });

  test("an action without a sentence says its code", () => {
    expect(journalSentence(entry({ action: "notification.read" }))).toBe("Lea: notification.read");
  });
});
