# 027 - Admin console enhancements

> 🕒 Study posted on Tuesday 2026/12/08 15:47
>
> 🕒 Issues completed on Tuesday 2026/12/08 16:17

Vince's question: the admin console (brief 024) is behind the app; what would bring it up to date? Decision: all six enhancements below, as one Epic, developed in auto mode.

## Context

The console knows what brief 024 described: bands with their songs and documents, users, band leader invitations, and team notes sent to everyone (#260). Since then the app gained setlists (briefs 026 to 031), gigs, venues and contacts (034, 036), push notifications and a homepage feed (025, 035). None of it shows in the console.

The `activity` table records one row per change (#43), kept a year, "the base for stats and the future activity feed". The console only reads it for a band's latest 20 events.

## Enhancements

Most valuable first. Each one reuses data the app already has.

1. **The band page catches up.** Setlists (current and archived, last edited), upcoming and past gigs, venues and contacts, and when the band last did something. The band list sorts by last activity and filters the bands quiet for 30 days.
2. **Users: engagement and every invitation.** Each user's last change and how many changes in the last 30 days; an "Inactive for 30 days" filter. The invitations page also lists the musicians' invitations sent by band leaders, open ones across every band, with "Send again" and "Revoke", as it does for band leader invitations.
3. **Targeted team notes.** A note goes to everyone, to band leaders only, or to one band's members. The text being written is kept in the browser until sent.
4. **The activity feed across bands.** One timeline of every band's events, newest first, filtered by band, by user and by kind (songs, setlists, gigs, members, account); the same English sentences as the band journal.
5. **Trends on the homepage.** Twelve weeks: how many people made a change each week, and what bands created (songs, setlists, gigs). Below, the gigs of the next seven days across bands.
6. ~~**A band's storage quota.**~~ Dropped on 2026/12/08 at Vince's request: the quota stays the same for every band.

## Decisions

- **The beta access code stays in `infra/`.** It is checked on every request; stored in the database, every request, bots included, would wake the database, which costs most when it wakes (brief 025, study 2026/12/08). Changing it keeps going through `terraform.tfvars` and `tofu apply`.
- **People active per week come from the activity table**, not the sessions: a session row only keeps its latest use, so it has no history. "Active" on the trends means "made a change", which the chart says.
- **No editing of bands' content from the console:** the read-only impersonation covers support cases, and admin edits would bypass band leaders.
- **Container and database wake-ups stay in Cockpit's dashboards:** reading them from the console would need a Cockpit token on the server.
- **Order:** 1, 2, 3 (small, missing today), then 4 and 5 (they share the activity queries, the feed first). 6 was dropped while the Epic was under way.
- **The whole Epic goes to production** once developed (Vince, 2026/12/08).
- English only, desktop first, as the rest of the console.

## Issues

- [#377 Admin enhancements Epic](https://github.com/TitoVince35/coverband/issues/377)
- [#371 Admin: the band page shows setlists, gigs, venues and last activity](https://github.com/TitoVince35/coverband/issues/371)
- [#372 Admin: users' last activity, and every open invitation](https://github.com/TitoVince35/coverband/issues/372)
- [#373 Admin: team notes to everyone, band leaders or one band](https://github.com/TitoVince35/coverband/issues/373)
- [#374 Admin: the activity feed across bands](https://github.com/TitoVince35/coverband/issues/374)
- [#375 Admin: twelve weeks of trends and the coming gigs on the homepage](https://github.com/TitoVince35/coverband/issues/375)
- ~~[#376 Admin: a band's documents quota, set from its page](https://github.com/TitoVince35/coverband/issues/376)~~ (dropped)
