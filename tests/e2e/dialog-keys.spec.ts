// The owner's report (6 December 2026): keys pressed while a dialog is open belong to the dialog. Delete behind the
// export dialog used to delete the selected board; Esc did not close it.
import { test, expect, type Page } from "@playwright/test";
import { pickMaterial } from "./util";

const S = <T>(page: Page, fn: (arg: any) => T, arg?: unknown) =>
  page.evaluate(fn as any, arg) as Promise<T>;

test("the export dialog: Delete leaves the selected board, Esc closes it", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await pickMaterial(page, "card-0.5");
  await page.getByTestId("start-go").click();
  const id = await S<string>(page, () => {
    const cf = (window as any).__cutforge;
    let b = "";
    cf.store.getState().apply((d: any) => {
      b = cf.ops.addRootPanel(d, -50, 40, 100, 80);
    });
    cf.store.getState().select({ kind: "panel", id: b });
    return b;
  });
  await page.getByTestId("open-export").click();
  await expect(page.getByTestId("export-dialog")).toBeVisible();
  await page.keyboard.press("Delete");
  await page.keyboard.press("Backspace");
  expect(
    await S<boolean>(
      page,
      (i: string) =>
        !!(window as any).__cutforge.store.getState().design.panels[i],
      id,
    ),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("export-dialog")).toHaveCount(0);
  // closed, the key is the workspace's again
  await page.keyboard.press("Delete");
  await expect
    .poll(() =>
      S<boolean>(
        page,
        (i: string) =>
          !!(window as any).__cutforge.store.getState().design.panels[i],
        id,
      ),
    )
    .toBe(false);
  expect(errors).toEqual([]);
});
