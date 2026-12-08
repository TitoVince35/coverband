# New name study

> 🕒 Brief posted on Tuesday 2026/12/08 11:47
>
> 🕒 Brief settled on Tuesday 2026/12/08 11:51

## The problem

The name "Coverband" is already taken by a very similar application (coverband.club).
Even though it is also in beta, and has been closed to the public for more than a year, this might be a problem.

I like our visual identity, and we should keep it.
Nevertheless, we might have to change the name.

## Impact

Changing the name means changing the domain, the email addresses, the titles, etc.
I want to know how difficult this will be (impact on the code) and what it will cost (impact on billing).

## Ideas

So far I have no idea for a new name.
I'd like some help there.

## Output

Make an artifact!

The study: [New name study](https://claude.ai/artifact/KVgZJ6FPRZGxaC6hJh5F32).

## Decisions

- **The other app is public:** as of 2026/12/08, coverband.club offers free sign-up, a French option and an installable app, for the same audience (amateur cover bands). The conflict is real, not theoretical.
- **Trademark:** the study checks whether "Coverband" is registered at INPI and EUIPO, but the main concern is being found and not confused, not a legal dispute: "cover band" is a common phrase.
- **Timing:** the rename, if it happens, is done before the public launch, while the app is still a beta by invitation: a new domain is a new origin, so every member reinstalls the app, logs in again and allows notifications again.
- **Code:** the name stays in one place (`APP_NAME`); the few literals ("The Coverband team", the SVG titles) move to it. The internal names (`@coverband/*` packages, storage keys, Scaleway resources) don't change.
- **The old domain** is kept for a year, its hosts redirected by GitHub Pages (like the bare domain since #367), never by the container.
- **Billing:** the study gives the new domain's and the email domain's real prices, from Scaleway's pricing, not estimates.
- **Name criteria:**
    - works in French and English;
    - short, easy to say and spell;
    - not tied to "cover" only: bands play their own songs too;
    - fits the current visual identity (the record and the setlist sheet), which stays;
    - a free domain (`.fr`, `.app` or `.com`);
    - no existing app or music product with the same name.
- **The artifact** holds:
    - the impact table (code, domain move, infrastructure, billing);
    - a shortlist of names, each checked for domain availability and existing products;
    - the recommended migration plan.
