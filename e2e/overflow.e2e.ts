import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { BASE_URL } from "./playwright.config";
import { addGig, addMusician, addSetlist, addSong, type Band, dateIn, newBand } from "./support";

// Nothing wider than a narrow phone's screen: no page scrolling sideways, nothing cut at the edge
// (the lyrics view's buttons and lines, cut by a long title; the repertoire's filters widening the
// page). Every page and the main dialogs, at 320 px, with the longest names a band would type.
test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 320, height: 800 } });

let band: Band;
let page: Page;
let songId: string;
let setlistId: string;
let gigId: string;

const LONG_TITLE =
  "The extraordinarily long and winding title of an imaginary song played by our band";

test.beforeAll(async ({ browser }) => {
  // Hyphens: a band name that can't wrap (it also makes the band leader's email).
  band = await newBand(browser, "Overflowingly-Long-Band-Name-For-Phones");
  // A musician with a long name, for the role menu and its confirmation (#384).
  await addMusician(browser, band, "Maximilienne-Alexandrine");
  page = band.leader;
  await page.setViewportSize({ width: 320, height: 800 });
  // The installed app, notifications not on yet: the home page offers them (#353).
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", { value: true });
    Object.defineProperty(Notification, "permission", { get: () => "default" });
    PushManager.prototype.getSubscription = async () => null;
  });
  songId = await addSong(band, {
    title: LONG_TITLE,
    artist: "The Imaginary Orchestra of Somewhere Very Far Away and Their Friends",
    style: "Progressive psychedelic garage",
    standardDuration: 295,
    tempo: 120,
    key: "B",
    notes: "Some notes that are quite long too, to see how the notes block behaves on a phone.",
    lyrics: [
      "A first invented line that goes on and on, much longer than any phone could ever show",
      "Short line",
      "",
      "Another invented verse, written only to test how the text wraps on a narrow screen",
    ].join("\n"),
  });
  // A photo with a long title, for the photo view.
  const photo = await page.request.post(`/api/bands/${band.slug}/songs/${songId}/documents`, {
    headers: { origin: BASE_URL },
    multipart: {
      file: {
        name: "photo.jpg",
        mimeType: "image/jpeg",
        buffer: readFileSync(fileURLToPath(new URL("./fixtures/photo.jpg", import.meta.url))),
      },
      title: `${LONG_TITLE} chord grid`,
    },
  });
  expect(photo.ok()).toBe(true);
  const short = await addSong(band, { title: "Short", artist: "Band" });
  await addSetlist(band, `${LONG_TITLE} setlist`, [
    { name: "A part with a long name for the test", songs: [songId, short] },
    { songs: [short] },
  ]);
  const res = await page.request.get(`/api/bands/${band.slug}/setlists`);
  setlistId = ((await res.json()) as { setlists: { id: string }[] }).setlists[0]?.id ?? "";
  const contact = await page.request.post(`/api/bands/${band.slug}/contacts`, {
    data: {
      name: "Marie-Josephine Extraordinarily-Long-Name of the Festival",
      type: "organizer",
      phone: "+33 6 12 34 56 78",
      email: "marie-josephine.extraordinarily-long@a-very-long-festival-domain.example.com",
    },
  });
  expect(contact.ok()).toBe(true);
  await page.request.post(`/api/bands/${band.slug}/contacts`, {
    data: { name: "Another contact with a long name too", type: "technical" },
  });
  gigId = await addGig(band, {
    date: dateIn(12),
    title: "The Extraordinarily-Long-Festival-Name-Of-Somewhere-Very-Far-Away",
    type: "private",
    // Every time of the day: the compact view's times line at its longest.
    getInTime: "17:30",
    soundcheckTime: "18:45",
    showTime: "21:30",
    venue: {
      name: "Salle-Polyvalente-Du-Mont-Saint-Michel-Et-Des-Environs",
      city: "Saint-Germain-sur-Moine-Et-Ailleurs",
      address: "A very long address: 1234 boulevard du Général de Gaulle, bâtiment C, escalier 4",
      links: [
        { url: "https://example.com/a-very-long-link-that-never-ends/and-goes-on", title: null },
      ],
      description: "A description long enough to wrap on a narrow phone screen, at least twice.",
    },
  });
});

/**
 * What goes past the screen's sides: the page scrolling sideways, an element out of the screen
 * that no ancestor within it clips (truncated text is fine), a scroll area scrolling sideways
 * that isn't meant to (`overflow-x-auto` is: the repertoire's filters).
 */
function overflows() {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const out = (r: DOMRect) => r.right > width + 1 || r.left < -1;
    const describe = (el: Element) => {
      const r = el.getBoundingClientRect();
      const text = (el.textContent ?? "").trim().slice(0, 40);
      return `<${el.tagName.toLowerCase()}> "${text}" [${Math.round(r.left)}..${Math.round(r.right)}]`;
    };
    const found: string[] = [];
    if (document.documentElement.scrollWidth > width + 1)
      found.push(`the page scrolls sideways (${document.documentElement.scrollWidth} px)`);
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || style.visibility === "hidden") continue;
      if (
        (style.overflowX === "auto" || style.overflowX === "scroll") &&
        el.scrollWidth > el.clientWidth + 1 &&
        !el.classList.contains("overflow-x-auto")
      )
        found.push(`scrolls sideways: ${describe(el)}`);
      if (!out(r)) continue;
      // Only the outermost element out of the screen, unless an ancestor clips it.
      const parent = el.parentElement;
      if (parent && out(parent.getBoundingClientRect())) continue;
      let clipped = false;
      for (let a = parent; a; a = a.parentElement) {
        if (getComputedStyle(a).overflowX !== "visible") {
          clipped = !out(a.getBoundingClientRect());
          break;
        }
      }
      if (!clipped) found.push(`out of the screen: ${describe(el)}`);
    }
    return found;
  });
}

async function check(url: string, open?: (p: Page) => Promise<Locator>) {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
  if (open) await expect(await open(page)).toBeVisible();
  expect.soft(await overflows()).toEqual([]);
}

const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true }).first();
const opens = async (p: Page, ...names: string[]) => {
  for (const name of names) await button(p, name).click();
  return p.getByRole("dialog");
};

test("pages fit a narrow phone", async () => {
  // Every page or dialog in one test: past 30 s on CI's runners.
  test.slow();
  const b = `/b/${band.slug}`;
  for (const [name, url] of [
    ["Account", "/account"],
    ["Contact", "/contact"],
    ["Band home", b],
    ["Lineup", `${b}/lineup`],
    ["Band settings", `${b}/settings`],
    ["Repertoire", `${b}/songs`],
    ["Archived songs", `${b}/songs/archived`],
    ["Setlists", `${b}/setlists`],
    ["Archived setlists", `${b}/setlists/archived`],
    ["Setlist", `${b}/setlists/${setlistId}`],
    ["Live", `${b}/setlists/${setlistId}/live`],
    ["Gigs", `${b}/gigs`],
    ["All gigs", `${b}/gigs?when=all`],
    ["New gig", `${b}/gigs/new`],
    ["Gig", `${b}/gigs/${gigId}`],
    ["Edit the gig", `${b}/gigs/${gigId}/edit`],
    ["Venues", `${b}/venues`],
    ["New venue", `${b}/venues/new`],
    ["Contacts", `${b}/contacts`],
  ] as const) {
    await test.step(name, () => check(url));
  }
  await test.step("Bands, with the notifications offer", () =>
    check("/", async (p) => p.getByText("Stay in the loop")));
  await test.step("Song, every block open", () =>
    check(`${b}/songs/${songId}`, async (p) => {
      for (const name of ["Details", "Lyrics", "Documents", "History"]) {
        const block = button(p, name);
        await expect(block).toBeVisible();
        if ((await block.getAttribute("aria-expanded")) === "false") await block.click();
      }
      return p.getByText("Short line");
    }));
});

test("dialogs and menus fit a narrow phone", async () => {
  // Every page or dialog in one test: past 30 s on CI's runners.
  test.slow();
  const b = `/b/${band.slug}`;
  const song = `${b}/songs/${songId}`;
  for (const [name, url, open] of [
    [
      "Band menu",
      b,
      async (p) => {
        await button(p, "Band menu").click();
        return p.getByRole("menu");
      },
    ],
    [
      "Account menu",
      b,
      async (p) => {
        await button(p, "Account").click();
        return p.getByRole("menu");
      },
    ],
    ["Invite a musician", `${b}/lineup`, (p) => opens(p, "Invite a musician")],
    ["Edit my instruments", `${b}/lineup`, (p) => opens(p, "Edit my instruments")],
    [
      "A member's role menu",
      `${b}/lineup`,
      async (p) => {
        await p
          .getByRole("button", { name: /^Actions for / })
          .first()
          .click();
        return p.getByRole("menu");
      },
    ],
    [
      "Make band leader",
      `${b}/lineup`,
      async (p) => {
        await p.getByRole("button", { name: /^Actions for Maximilienne/ }).click();
        await p.getByRole("menuitem", { name: "Make band leader" }).click();
        return p.getByRole("alertdialog");
      },
    ],
    ["Add a song", `${b}/songs`, (p) => opens(p, "Add a song")],
    ["Edit the song", song, (p) => opens(p, "Edit the song")],
    ["Edit the details", song, (p) => opens(p, "Details", "Edit the details")],
    ["Add a link", song, (p) => opens(p, "Add a link")],
    ["Add a document", song, (p) => opens(p, "Documents", "Add a document")],
    ["Edit the lyrics", song, (p) => opens(p, "Lyrics", "Edit")],
    ["Lyrics view", song, (p) => opens(p, "Lyrics", "View")],
    [
      "Photo view",
      song,
      async (p) => {
        await button(p, "Documents").click();
        await p.getByRole("button", { name: /^The extraordinarily.*chord grid Photo/ }).click();
        return p.getByRole("dialog");
      },
    ],
    ["Add songs", `${b}/setlists/${setlistId}`, (p) => opens(p, "Add songs")],
    ["New setlist", `${b}/setlists`, (p) => opens(p, "New setlist")],
    [
      "A gig's actions",
      `${b}/gigs`,
      async (p) => {
        await p
          .getByRole("button", { name: /^Actions for / })
          .first()
          .click();
        return p.getByRole("menu");
      },
    ],
    [
      "Cancel a gig",
      `${b}/gigs/${gigId}`,
      async (p) => {
        await p.getByRole("button", { name: /^Actions for / }).click();
        await p.getByRole("menuitem", { name: /Cancel the gig/ }).click();
        return p.getByRole("alertdialog");
      },
    ],
    [
      "Add a gig's contact",
      `${b}/gigs/${gigId}/edit`,
      async (p) => {
        await button(p, "Add contact").click();
        await p.getByRole("dialog").getByRole("combobox", { name: "Name" }).fill("A");
        return p.getByRole("dialog");
      },
    ],
    [
      "Merge contacts",
      `${b}/contacts`,
      async (p) => {
        await p
          .getByRole("button", { name: /^Actions for / })
          .first()
          .click();
        await p.getByRole("menuitem", { name: "Merge with…" }).click();
        return p.getByRole("dialog");
      },
    ],
    [
      "New gig: venue search",
      `${b}/gigs/new`,
      async (p) => {
        await p.getByRole("combobox", { name: "Venue" }).fill("Salle");
        return p.getByRole("listbox");
      },
    ],
    [
      "New gig: a new venue",
      `${b}/gigs/new`,
      async (p) => {
        await button(p, "New venue").click();
        await button(p, "Add a link").click();
        return p.getByLabel("Web address");
      },
    ],
  ] satisfies [string, string, (p: Page) => Promise<Locator>][]) {
    await test.step(name, () => check(url, open));
  }
});
