// Open closed sections the way a user does, by clicking their titles.
export async function unfold(page, ...sections) {
  for (const section of sections)
    if ((await page.getAttribute(section, "open")) === null)
      await page.click(section + " > summary");
}

// Reach something in the sidebar, which folds into a bar on small screens.
export async function unfoldRail(page, selector) {
  const folded = await page
    .locator(selector)
    .first()
    .evaluate((el) => !!el.closest("#rail.folded > :not(#railBar, #saveError)"))
    .catch(() => false);
  if (folded && (await page.isVisible("#railToggle")))
    await page.click("#railToggle");
}
