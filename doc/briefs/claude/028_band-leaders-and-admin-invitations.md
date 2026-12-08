# 028 - Several band leaders, and admins inviting into a band

> 🕒 Study posted on Tuesday 2026/12/08 16:50
>
> 🕒 Issues completed on Tuesday 2026/12/08 17:20

Vince's request (todo list): "ability to have many band leaders, admin can invite users to a band". This study challenges both and plans them.

## What exists today

- **The model already allows several leaders.** The role lives on the membership (`band_members.role`), not on the band; the admin console's band list already shows "leaders", plural; deleting a user is refused when they lead a band **alone** (`bandsLedAlone`). What is missing is any way to get a second one: the only leader of a band is the one who created it, when accepting their leader invitation.
- **Nobody's role ever changes**, and nobody can leave a band or be removed from it.
- **Invitations come in two kinds:** a leader invitation, sent by an admin, creates a new band (`band_id` null); a musician invitation, sent by a band leader, joins their band. Accepting branches on the role (`onboarding/service.ts`).
- **What a band leader can do that a musician can't:** invite musicians and revoke their invitations, change the band's genre and logo, delete a song for good, delete any setlist, gig, poster or document (a musician only those they added).

## Challenges

1. **"Many band leaders" is a way to become one, not a new model.** No migration of the membership table: the work is a promotion, a stepping down, and the guard that a band never ends up with no leader.
2. **Who makes someone a band leader?** Three possible paths: a leader promotes a member, an invitation as leader into the band, an admin. All three are useful, but the app should keep one simple path: a member joins, then a band leader promotes them. The admin gets the other two, for support.
3. **Equal leaders can fight.** If any leader can demote any other, a newcomer promoted by mistake can demote the founder. A leader steps down only themselves; changing another leader's role goes through an admin.
4. **The last leader can't step down**, nor be demoted by an admin, unless another member becomes leader in the same move. Checked in the transaction, with the band's memberships locked, so two leaders stepping down at once can't both succeed.
5. **"Invite users to a band" includes people who already have an account.** An existing user is still invited, not added: they accept, logged in, as they do today when a leader invites them. Adding someone to a band without their consent would put a band on their phone they never asked for.
6. **An admin's invitation as band leader into an existing band** is a third kind of invitation: role `leader` with a band. Two places assume "leader means a new band" and must change: accepting (branch on the band, not the role) and the band journal, which hides a leader's `member.joined` because "created the band" already says it. That hiding must only apply to the founder.
7. **Not asked, but close:** leaving a band and removing a member. With several leaders, a removed member is the next question. Left out of this study, added to the todo list.

## Plan

### 1. A band leader makes a member a band leader, and steps down

- On the lineup, a band leader's menu on a musician's row: "Make band leader", confirmed in a dialog that lists what a band leader can do.
- On their own row, a leader who isn't the only one: "Step down as band leader", confirmed. The only leader sees why they can't (a short text, not a hidden button).
- API: `PATCH /api/bands/:bandSlug/members/:userId` with `{ role }`, band leaders only. A leader may promote a musician, or set their own role to musician; nothing else (403). The last leader stepping down gets a 409 with a new error code (translated, tested).
- Journal events `member.promoted` and `member.stepped_down`, with their sentences in the band journal, on the homepage feed and in the admin console. No push notification: the promoted member sees their badge and the leader's actions at their next visit.

### 2. Admin: a member's role from the band page

- On the admin console's band page, each member's role can be switched (musician ↔ band leader), confirmed. Covers the support cases: the only leader is gone, a leader promoted by mistake.
- The same "never without a leader" rule (409). Journal event `member.role_changed`, the admin as actor.

### 3. Admin: invite someone into a band, as musician or band leader

- On the admin console's band page, "Invite": email, role (musician or band leader), language. The email is the musician invitation's, in both languages, with "as band leader" when it is one; the inviter's name is the admin's, as for leader invitations.
- The invitation has the band and the role: `role = leader` with a band becomes possible. Accepting branches on the band: with one, join it with the invitation's role; without, create a band (as now). The invitation page shows "join <band>" for both roles.
- The band's leaders see these invitations in their lineup, as their own (they can send them again or revoke them); the admin console lists them under "Band invitations" (today "Musician invitations"), with a Role column. "Leader invitations" stay the invitations that create a new band.
- The journal shows a leader joining an existing band; only the founder's join stays hidden. The activity rows recorded so far are all founders' joins: a migration marks them.

## Decisions

- In the app, one way to become a band leader: be promoted by one. Inviting directly as band leader is admin only.
- A band leader steps down only themselves; changing another leader's role is admin only.
- A band always keeps at least one band leader, checked in the database transaction.
- Existing accounts are invited, never added directly.
- Leaving a band and removing a member: not in this Epic (todo list).
- Order: 1, 2, 3 (3 reuses the "role in a band" wording and the journal sentences from 1 and 2).

## Issues

- [#387 Band leaders and admin invitations Epic](https://github.com/TitoVince35/coverband/issues/387)
- [#384 Several band leaders: promote a member, step down](https://github.com/TitoVince35/coverband/issues/384)
- [#385 Admin: change a member's role from the band page](https://github.com/TitoVince35/coverband/issues/385)
- [#386 Admin: invite someone into a band, as musician or band leader](https://github.com/TitoVince35/coverband/issues/386)
