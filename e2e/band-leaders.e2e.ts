import { expect, test } from "@playwright/test";
import { addMusician, type Band, newBand } from "./support";

// Several band leaders (#384): the band leader makes a musician band leader, then steps down.
test.describe.configure({ mode: "serial" });

let band: Band;
let max: Awaited<ReturnType<typeof addMusician>>;

test.beforeAll(async ({ browser }) => {
  band = await newBand(browser, "Leaders");
  max = await addMusician(browser, band, "Max");
});

test("the only band leader can't step down", async () => {
  const { leader } = band;
  await leader.goto(`/b/${band.slug}/lineup`);
  await leader.getByRole("button", { name: `Actions for ${band.leaderName}` }).click();
  await expect(leader.getByRole("menuitem", { name: "Step down as band leader" })).toBeDisabled();
  await expect(leader.getByText("You're the only band leader")).toBeVisible();
  await leader.keyboard.press("Escape");
});

test("musicians see no role actions", async () => {
  await max.page.goto(`/b/${band.slug}/lineup`);
  await expect(max.page.getByText(band.leaderName)).toBeVisible();
  await expect(max.page.getByRole("button", { name: /^Actions for / })).toHaveCount(0);
});

test("the band leader makes a musician band leader", async () => {
  const { leader } = band;
  await leader.getByRole("button", { name: `Actions for ${max.name}` }).click();
  await leader.getByRole("menuitem", { name: "Make band leader" }).click();
  const dialog = leader.getByRole("alertdialog");
  await expect(dialog.getByText(`Make ${max.name} a band leader?`)).toBeVisible();
  await dialog.getByRole("button", { name: "Make band leader" }).click();
  await expect(leader.getByText(`${max.name} is now a band leader`)).toBeVisible();
  const row = leader.getByRole("listitem").filter({ hasText: max.name });
  await expect(row.getByText(/^band leader$/i)).toBeVisible();
  // Another band leader's row has no actions.
  await expect(leader.getByRole("button", { name: `Actions for ${max.name}` })).toHaveCount(0);

  // The journal says it, and the new band leader can now invite.
  await leader.goto(`/b/${band.slug}`);
  await expect(leader.getByText(`${band.leaderName} made ${max.name} a band leader`)).toBeVisible();
  await max.page.goto(`/b/${band.slug}/lineup`);
  await expect(max.page.getByRole("button", { name: "Invite a musician" })).toBeVisible();
});

test("a band leader steps down while another one remains", async () => {
  const { leader } = band;
  await leader.goto(`/b/${band.slug}/lineup`);
  await leader.getByRole("button", { name: `Actions for ${band.leaderName}` }).click();
  await leader.getByRole("menuitem", { name: "Step down as band leader" }).click();
  const dialog = leader.getByRole("alertdialog");
  await expect(dialog.getByText(`You stay in ${band.name} as a musician.`)).toBeVisible();
  await dialog.getByRole("button", { name: "Step down" }).click();
  await expect(leader.getByText("You're no longer a band leader")).toBeVisible();
  await expect(leader.getByRole("button", { name: "Invite a musician" })).toHaveCount(0);
  await expect(leader.getByRole("button", { name: /^Actions for / })).toHaveCount(0);
});
