// A visit to the other design with a chart on the table. Runs with both designs behind the real web server.
import { expect, test } from "@playwright/test";
import { listen, open, press, stored } from "./both/steps";
import { png } from "./samples";

/** Two axes, and a blue line that climbs from one end to the other. */
const climb = (name: string) =>
  png(
    640,
    400,
    (x, y) => {
      if ((x >= 60 && x < 62 && y >= 40 && y < 342) || (y >= 340 && y < 342 && x >= 60 && x < 600)) return [40, 40, 40, 255];
      return x >= 70 && x < 590 && Math.abs(y - (330 - (x - 70) / 2)) < 2 ? [30, 80, 200, 255] : [255, 255, 255, 255];
    },
    name,
  );

test("the chart on the table is still there after a visit to the classic design, which keeps nothing itself", async ({ page }) => {
  const faults = listen(page);
  const title = page.getByRole("textbox", { name: "Title" });
  await open(page, "/editor/", "new");
  await expect(page.locator(".series-count").first()).toHaveText("12 points");
  await page.locator("input[type=file]").setInputFiles(climb("climb.png"));
  await expect(page.getByText("640 × 400 px")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".desk[data-busy]")).toHaveCount(0);
  await title.fill("Tides at Low Wick");
  await page.getByRole("button", { name: "Project" }).click();
  await expect(page.locator("#project")).toContainText("Kept in this browser at");
  await page.keyboard.press("Escape");
  await page.screenshot({ path: "../.shots/classic-1-new.jpg", type: "jpeg", quality: 82 });

  await press(page, "new");
  await expect(page.getByRole("heading", { name: "Digitize a chart" })).toBeVisible();
  await page.locator("input[type=file]").first().setInputFiles(climb("other.png"));
  await expect(page.getByText("other.png")).toBeVisible();
  await page.screenshot({ path: "../.shots/classic-2-classic.jpg", type: "jpeg", quality: 82 });
  // Language and theme belong to both designs. Of a chart the classic one stores nothing, so there is nothing to take over.
  expect(await stored(page)).toEqual({});

  await open(page, "/editor/", "new");
  await expect(title).toHaveValue("Tides at Low Wick");
  await expect(page.getByText("640 × 400 px")).toBeVisible();
  expect(faults).toEqual([]);
});
