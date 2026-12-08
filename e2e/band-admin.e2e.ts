import { expect, type Page, test } from "@playwright/test";
import { ADMIN_APP_URL } from "./playwright.config";
import {
  ADMIN,
  addGig,
  addMusician,
  addSetlist,
  adminAppLogin,
  type Band,
  dateIn,
  email,
  invitationLink,
  login,
  newBand,
  openAdminRow,
  PASSWORD,
} from "./support";

// The admin app and a band (#246 to #249): the band leader kept out, viewed as, the band
// suspended, then deleted.
test.describe.configure({ mode: "serial" });

let band: Band;
let leader: Page;

test.beforeAll(async ({ browser }) => {
  band = await newBand(browser, "Moderated");
  leader = band.leader;
});

test.afterAll(async () => {
  await leader?.context().close();
});

test("the admin app refuses the band leader, who isn't an admin (#246)", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await adminAppLogin(page, band.leaderEmail, PASSWORD);
  await expect(page.getByText("This console is for administrators only.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.context().close();
});

test("an admin finds the band leader in the admin app, then views the app as them (#249)", async ({
  page,
  browser,
}) => {
  await adminAppLogin(page, ADMIN, PASSWORD);
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await page.goto(`${ADMIN_APP_URL}/#/users`);
  await page.getByPlaceholder("Search by email or name").fill(band.leaderEmail);
  await expect(page.getByText("1-1 of 1")).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: band.leaderEmail });
  await expect(row).toContainText(band.name);
  await expect(row.getByLabel("band leader")).toBeVisible();
  await expect(row).toContainText("Guitar");
  await openAdminRow(page, band.leaderEmail);
  await expect(page.getByRole("heading", { name: "Lea Leader" })).toBeVisible();
  await expect(page.getByText("Last session")).toBeVisible();

  // The admin app opens the web app's page, which starts it once confirmed.
  const link = page.getByRole("link", { name: "View the app as this user" });
  const href = (await link.getAttribute("href")) ?? "";
  expect(href).toMatch(/\/impersonate\/[0-9a-f-]{36}$/);
  const web = await (await browser.newContext()).newPage();
  await login(web, ADMIN, PASSWORD);
  await web.goto(new URL(href).pathname);
  await web.getByRole("button", { name: "View the app as Lea Leader" }).click();
  await expect(web.getByText("Viewing the app as Lea Leader: read-only.")).toBeVisible();
  await expect(web.getByRole("link", { name: band.name })).toBeVisible();
  // Read-only (#214).
  await web.goto("/account");
  await web.getByLabel("Nickname").fill("Hacked");
  await web.getByRole("button", { name: "Update" }).click();
  await expect(web.getByText("Read-only while viewing the app as another user.")).toBeVisible();
  await web.getByRole("button", { name: "Stop" }).click();
  await expect(web.getByText("Viewing the app as Lea Leader")).toBeHidden();
  await web.context().close();
});

/** The admin app, on the e2e band's page. */
async function adminBandPage(page: Page) {
  await adminAppLogin(page, ADMIN, PASSWORD);
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await page.goto(`${ADMIN_APP_URL}/#/bands`);
  await page.getByPlaceholder("Search by name").fill(band.name);
  await expect(page.getByText("1-1 of 1")).toBeVisible();
  await openAdminRow(page, band.name);
  await expect(page.getByRole("heading", { name: band.name })).toBeVisible();
}

test("an admin sees what the band does: setlists, gigs, last activity (#371)", async ({ page }) => {
  await addSetlist(band, "Summer tour", [{ songs: [] }]);
  await addGig(band, { date: dateIn(10), title: "Fête du port" });
  await adminBandPage(page);
  await expect(page.getByText("Last edited: Summer tour", { exact: false })).toBeVisible();
  await expect(page.getByText(/Next: .*Fête du port/)).toBeVisible();
  await expect(page.getByText(/last activity (?!never)/)).toBeVisible();
  // The list: sorted by last activity, and this band isn't quiet.
  await page.goto(`${ADMIN_APP_URL}/#/bands`);
  await expect(page.getByRole("button", { name: "Last activity" })).toBeVisible();
  await page.getByPlaceholder("Search by name").fill(band.name);
  await expect(page.getByText("1-1 of 1")).toBeVisible();
  await page.getByRole("button", { name: "Quiet for 30 days" }).click();
  await expect(page.getByText("No results found")).toBeVisible();
});

test("an admin changes a member's role, never leaving the band without a band leader (#385)", async ({
  page,
  browser,
}) => {
  const max = await addMusician(browser, band, "Max");
  await adminBandPage(page);
  const lineup = page.getByRole("listitem");
  // The only band leader stays one.
  await lineup
    .filter({ hasText: band.leaderName })
    .getByRole("button", { name: "Make musician" })
    .click();
  await page.getByRole("dialog").getByRole("button", { name: "Make musician" }).click();
  await expect(page.getByText("A band keeps at least one band leader")).toBeVisible();

  await lineup
    .filter({ hasText: max.name })
    .getByRole("button", { name: "Make band leader" })
    .click();
  await expect(page.getByText(`Make ${max.name} a band leader of ${band.name}?`)).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Make band leader" }).click();
  await expect(page.getByText(`${max.name} is now a band leader`)).toBeVisible();
  // Now a band leader: the button turns the other way.
  await expect(
    lineup.filter({ hasText: max.name }).getByRole("button", { name: "Make musician" }),
  ).toBeVisible();
  await expect(page.getByText(`made ${max.name} a band leader`)).toBeVisible();

  // The band's journal tells the members, and the new band leader can invite.
  await max.page.goto(`/b/${band.slug}/lineup`);
  await expect(max.page.getByRole("button", { name: "Invite a musician" })).toBeVisible();
  await max.page.context().close();
});

test("an admin invites someone into the band as band leader, who joins as one (#386)", async ({
  page,
  browser,
}) => {
  const address = email("cora-moderated");
  await adminBandPage(page);
  await page.getByRole("button", { name: "Invite", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(`Invite someone into ${band.name}`)).toBeVisible();
  await dialog.getByLabel("Email", { exact: true }).fill(address);
  await dialog.getByLabel("Role").selectOption("leader");
  await dialog.getByLabel("Email's language").selectOption("en");
  await dialog.getByRole("button", { name: "Send invitation" }).click();
  await expect(page.getByText(`Invitation sent to ${address}`)).toBeVisible();
  await page.goto(`${ADMIN_APP_URL}/#/band-invitations`);
  await expect(
    page.getByRole("row").filter({ hasText: address }).getByText("Band leader"),
  ).toBeVisible();

  // The band leader sees it with their own.
  await leader.goto(`/b/${band.slug}/lineup`);
  const invited = leader.getByRole("listitem").filter({ hasText: address });
  await expect(invited.getByText(/^band leader$/i)).toBeVisible();

  const cora = await (await browser.newContext()).newPage();
  await cora.goto(await invitationLink(address));
  await expect(cora.getByText(`Join ${band.name}`).first()).toBeVisible();
  await expect(cora.getByText(`to join ${band.name} as band leader`)).toBeVisible();
  await cora.getByLabel("First name").fill("Cora");
  await cora.getByLabel("Last name").fill("Leader");
  await cora.getByLabel("Main instrument").fill("Drums");
  await cora.getByLabel("Main instrument").press("Escape");
  await cora.getByLabel("Main instrument").press("Enter");
  await cora.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await cora.getByLabel("Confirm password").fill(PASSWORD);
  await cora.getByRole("button", { name: "Next" }).click();
  await cora.getByRole("button", { name: "Join the band" }).click();
  await expect(cora.getByRole("heading", { name: band.name })).toBeVisible();
  // The journal tells it (only a founder's join is left out), and she leads.
  await expect(cora.getByText("Cora Leader joined the band")).toBeVisible();
  await cora.getByRole("link", { name: "Lineup" }).click();
  await expect(cora.getByRole("button", { name: "Invite a musician" })).toBeVisible();
  await cora.context().close();
});

test("an admin sees the band leader's musician invitation and revokes it (#372)", async ({
  page,
}) => {
  const email = `invited-${Date.now()}@e2e.localhost`;
  const sent = await band.leader.request.post(`/api/bands/${band.slug}/invitations`, {
    data: { email, language: "en" },
  });
  expect(sent.ok()).toBe(true);
  await adminAppLogin(page, ADMIN, PASSWORD);
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await page.goto(`${ADMIN_APP_URL}/#/band-invitations`);
  const row = page.getByRole("row").filter({ hasText: email });
  await expect(row.getByText(band.name)).toBeVisible();
  await row.getByRole("button", { name: "Revoke" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Revoke" }).click();
  await expect(page.getByText("Invitation revoked")).toBeVisible();
  await expect(row).toBeHidden();
});

test("an admin writes a note to the band's members only; the draft is kept (#373)", async ({
  page,
}) => {
  const text = `E2E band note ${Date.now()}`;
  await adminAppLogin(page, ADMIN, PASSWORD);
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await page.goto(`${ADMIN_APP_URL}/#/notifications`);
  await page.getByRole("button", { name: "Write a note" }).click();
  await page.getByLabel("To", { exact: true }).selectOption({ label: "The members of one band" });
  await page.getByLabel("Band", { exact: true }).selectOption({ label: band.name });
  await page.getByLabel("Text").fill(text);
  // Closed and opened again: still there.
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Write a note" }).click();
  await expect(page.getByLabel("Text")).toHaveValue(text);
  await page.getByRole("button", { name: "Preview" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(`Send this note to the members of ${band.name}?`)).toBeVisible();
  await dialog.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText(`Note sent to the members of ${band.name}`)).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: text })).toContainText(band.name);

  // The band leader sees it; the admin, in no band, doesn't.
  await leader.goto("/");
  const note = leader.getByRole("alertdialog");
  await expect(note).toContainText(text);
  await note.getByRole("button", { name: "OK" }).click();
  const web = await page.context().newPage();
  await login(web, ADMIN, PASSWORD);
  await expect(web.getByRole("alertdialog").filter({ hasText: text })).toBeHidden();
  await web.close();
});

test("an admin follows the band's activity in the feed, by kind (#374)", async ({ page }) => {
  await adminBandPage(page);
  await page.getByRole("link", { name: "All its activity" }).click();
  await expect(page.getByText(`Band: ${band.name}`)).toBeVisible();
  await expect(page.getByText(/created the setlist “Summer tour”/)).toBeVisible();
  await page.getByLabel("Kind").click();
  await page.getByRole("option", { name: "Gigs, venues and contacts" }).click();
  await expect(page.getByText(/created the gig “Fête du port”/)).toBeVisible();
  await expect(page.getByText(/created the setlist/)).toBeHidden();
  // The band's filter removed: every band's gigs.
  await page.getByRole("button", { name: `Remove the filter Band: ${band.name}` }).click();
  await expect(page.getByText(`Band: ${band.name}`)).toBeHidden();
});

test("an admin suspends the band: its members only see that, until it's enabled (#248)", async ({
  page,
}) => {
  await adminBandPage(page);
  // Deleting comes only once it's disabled.
  await expect(page.getByRole("button", { name: "Delete band" })).toBeDisabled();
  await page.getByRole("button", { name: "Disable band" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Disable" }).click();
  await expect(page.getByText(/suspended since/)).toBeVisible();
  await expect(page.getByText("E2E Admin suspended the band")).toBeVisible();

  await leader.goto("/");
  await expect(leader.getByText("Suspended")).toBeVisible();
  await leader.getByRole("link", { name: band.name }).first().click();
  await expect(leader.getByRole("heading", { name: "This band is suspended" })).toBeVisible();

  await page.getByRole("button", { name: "Enable band" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Enable" }).click();
  await expect(page.getByText(/suspended since/)).toBeHidden();
  await leader.reload();
  await expect(leader.getByRole("heading", { name: band.name })).toBeVisible();
});

// Last: the band is gone afterwards.
test("an admin deletes the band for good, its name typed to confirm (#248)", async ({ page }) => {
  await adminBandPage(page);
  await page.getByRole("button", { name: "Disable band" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Disable" }).click();
  await page.getByRole("button", { name: "Delete band" }).click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: "Delete for good" });
  await dialog.getByLabel("Type the band's name to confirm").fill("E2E Moderated");
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel("Type the band's name to confirm").fill(band.name);
  await confirm.click();
  await expect(page.getByText("Band deleted")).toBeVisible();
  await expect(page.getByText("No results found.")).toBeVisible();

  // The band leader keeps their account, without the band.
  await leader.goto("/");
  await expect(leader.getByRole("link", { name: band.name })).toHaveCount(0);
});
