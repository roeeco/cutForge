// The owner (6 December 2026): Guided, Workshop and Quick build can be chosen on the welcome screen.
import { test, expect, type Page } from "@playwright/test";
import { needsLevel } from './util';

const S = <T>(page: Page, fn: (arg: any) => T, arg?: unknown) =>
  page.evaluate(fn as any, arg) as Promise<T>;
const mode = (page: Page) =>
  S<string | undefined>(
    page,
    () => (window as any).__cutforge.store.getState().viewPrefs.mode,
  );

test("the welcome screen switches between Guided, Quick build and Workshop", async ({
  page,
}) => {
  needsLevel('quick');
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.getByTestId("material-dialog")).toBeVisible();
  await expect(page.getByTestId("start-mode-workshop")).toHaveAttribute(
    "aria-checked",
    "true",
  );
  // Quick build: its welcome screen offers missions
  await page.getByTestId("start-mode-quick").click();
  expect(await mode(page)).toBe("quick");
  await expect(page.getByTestId("material-dialog")).toBeVisible();
  await expect(page.getByTestId("start-missions")).toBeVisible();
  // Guided has a welcome screen of its own, with the same switch
  await page.getByTestId("start-mode-guided").click();
  expect(await mode(page)).toBe("guided");
  await expect(page.getByTestId("g-start")).toBeVisible();
  await expect(page.getByTestId("start-mode-guided")).toHaveAttribute(
    "aria-checked",
    "true",
  );
  // and back to Workshop's
  await page.getByTestId("start-mode-workshop").click();
  expect(await mode(page)).toBe("workshop");
  await expect(page.getByTestId("material-dialog")).toBeVisible();
  await expect(page.getByTestId("start-missions")).toHaveCount(0);
  // starting blank keeps the level chosen
  await page.getByTestId("start-go").click();
  await expect(page.getByTestId("material-dialog")).toHaveCount(0);
  expect(await mode(page)).toBe("workshop");
  expect(errors).toEqual([]);
});

test("a class that locks the level shows no switch", async ({ page }) => {
  await page.goto("/");
  await S(page, () =>
    (window as any).__cutforge.store
      .getState()
      .setPrefs({ mode: "quick", modeLocked: true }),
  );
  await expect(page.getByTestId("material-dialog")).toBeVisible();
  await expect(page.getByTestId("start-modes")).toHaveCount(0);
});
