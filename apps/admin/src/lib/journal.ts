import type { ActivityAction } from "@coverband/shared";

/** A band journal entry, as `GET /api/admin/bands/:id` gives it (the web app's journal). */
export type JournalEntry = {
  id: string;
  action: ActivityAction;
  createdAt: string;
  actorName: string | null;
  song?: string | null;
  /** A setlist's current title, a gig's title or venue (null once deleted). */
  setlist?: string | null;
  gig?: string | null;
  status?: string | null;
  genre?: string | null;
  logo?: "changed" | "removed";
  /** The member made band leader (#384), null once deleted. */
  member?: string | null;
  /** The role an admin gave a member (#385). */
  role?: string | null;
};

/**
 * Each event in a sentence, in English (the web app's `journal.*` sentences, and the account
 * events of the activity feed, #374): `{name}` who did it, `{song}`, `{setlist}` and `{gig}` what.
 * An action without one (added later) says its code.
 */
const SENTENCES: Partial<Record<ActivityAction, string>> = {
  "band.created": "{name} created the band",
  "member.joined": "{name} joined the band",
  "band.genre_changed": "{name} changed the genre",
  "band.logo_changed": "{name} changed the band's logo",
  "invitation.sent": "{name} invited a musician",
  "invitation.resent": "{name} sent an invitation again",
  "invitation.revoked": "{name} cancelled an invitation",
  "member.instruments_changed": "{name} updated their instruments",
  "member.promoted": "{name} made {member} a band leader",
  "member.stepped_down": "{name} stepped down as band leader",
  "song.added": "{name} added {song}",
  "song.updated": "{name} updated {song}",
  "song.status_changed": "{name} marked {song} as {status}",
  "song.archived": "{name} archived {song}",
  "song.restored": "{name} restored {song}",
  "song.deleted": "{name} deleted {song}",
  "song.lyrics_changed": "{name} updated the lyrics of {song}",
  "song.document_added": "{name} added a document to {song}",
  "song.document_removed": "{name} removed a document from {song}",
  "band.disabled": "{name} suspended the band",
  "band.enabled": "{name} made the band active again",
  "band.deleted": "{name} deleted the band",
  "setlist.created": "{name} created {setlist}",
  "setlist.renamed": "{name} renamed {setlist}",
  "setlist.archived": "{name} archived {setlist}",
  "setlist.restored": "{name} restored {setlist}",
  "setlist.deleted": "{name} deleted {setlist}",
  "setlist.updated": "{name} updated {setlist}",
  "gig.created": "{name} created {gig}",
  "gig.updated": "{name} updated {gig}",
  "gig.settled": "{name} settled {gig}",
  "gig.postponed": "{name} postponed {gig}",
  "gig.cancelled": "{name} cancelled {gig}",
  "gig.deleted": "{name} deleted {gig}",
  "gig.program_link_added": "{name} added a link to the program of {gig}",
  "gig.program_updated": "{name} updated the program of {gig}",
  "gig.contact_added": "{name} added a contact to {gig}",
  "gig.poster_added": "{name} added a poster to {gig}",
  "gig.poster_removed": "{name} removed a poster from {gig}",
  "venue.created": "{name} added a venue",
  "venue.updated": "{name} updated a venue",
  "venue.deleted": "{name} deleted a venue",
  "band_contact.created": "{name} added a contact",
  "band_contact.updated": "{name} updated a contact",
  "band_contact.deleted": "{name} deleted a contact",
  "band_contact.merged": "{name} merged two contacts",
  "user.registered": "{name} created their account",
  "user.profile_updated": "{name} updated their profile",
  "user.avatar_changed": "{name} changed their picture",
  "user.impersonated": "{name} viewed the app as another user",
  "user.banned": "{name} blocked a user",
  "user.unbanned": "{name} unblocked a user",
  "user.deleted": "{name} deleted a user",
  "user.push_enabled": "{name} turned notifications on for a device",
  "user.push_disabled": "{name} turned notifications off for a device",
  "contact.sent": "{name} sent a message with the contact form",
  "notification.sent": "{name} sent a note from the team",
};

/**
 * The sentence of a journal entry. In the activity feed (#374), an invitation outside any band
 * (`outsideBand`) is a band leader's; in a band, its `role` says (#386).
 */
export function journalSentence(entry: JournalEntry, { outsideBand = false } = {}) {
  const name = entry.actorName ?? "Someone";
  // A new band's leader (outside any band), or a band leader invited into a band (#386).
  if ((outsideBand || entry.role === "leader") && entry.action.startsWith("invitation.")) {
    return {
      "invitation.sent": `${name} invited a band leader`,
      "invitation.resent": `${name} sent a band leader invitation again`,
      "invitation.revoked": `${name} cancelled a band leader invitation`,
    }[entry.action as "invitation.sent" | "invitation.resent" | "invitation.revoked"];
  }
  if (entry.action === "band.genre_changed") {
    return entry.genre
      ? `${name} changed the genre to ${entry.genre}`
      : `${name} removed the genre`;
  }
  if (entry.action === "member.role_changed") {
    const member = entry.member ?? "a member";
    return entry.role === "musician"
      ? `${name} made ${member} a musician again`
      : `${name} made ${member} a band leader`;
  }
  if (entry.action === "band.logo_changed" && entry.logo === "removed") {
    return `${name} removed the band's logo`;
  }
  const sentence = SENTENCES[entry.action];
  if (!sentence) return `${name}: ${entry.action}`;
  return sentence
    .replace("{name}", name)
    .replace("{song}", entry.song ? `“${entry.song}”` : "a song")
    .replace("{setlist}", entry.setlist ? `the setlist “${entry.setlist}”` : "a setlist")
    .replace("{gig}", entry.gig ? `the gig “${entry.gig}”` : "a gig")
    .replace("{member}", entry.member ?? "a member")
    .replace("{status}", entry.status ?? "?");
}
