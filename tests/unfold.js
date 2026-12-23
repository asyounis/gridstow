// Open closed sections the way a user does, by clicking their titles.
export async function unfold(page, ...sections) {
  for (const section of sections)
    if ((await page.getAttribute(section, "open")) === null)
      await page.click(section + " > summary");
}
