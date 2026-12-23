// The two windows for share links: one to copy a link, one to accept a design
// that came with one.
import { layoutSubject } from "./arrangement.js";
import { partIcon } from "./partCards.js";
import { downloadBlob } from "./print.js";
import { longLength, writeHash } from "./share.js";
import { watchThumbnail } from "./thumbnails.js";

const $ = (id) => document.getElementById(id);
const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");
const kind = ({ arrangements }, isProject) =>
  isProject ? "project" : arrangements.length ? "layout" : "part";

// Phones can hand a link or file straight to another app or device.
async function send(data) {
  try {
    await navigator.share(data);
  } catch (error) {
    // Closing the phone's own menu is not a problem to report.
    if (error.name !== "AbortError")
      $("shareStatus").textContent =
        "Couldn’t send it from here. Use the other buttons instead.";
  }
}

// Offer a link to a part, layout or project, or a file if it is too detailed.
export async function shareDesign(shared, isProject = false) {
  const address = new URL("./", location.href);
  let hash = null;
  try {
    hash = await writeHash(shared, isProject);
  } catch {
    // Older browsers can't compress a link. A file still works.
  }
  const link = hash && address.href + hash;
  $("shareTitle").textContent = "Share “" + shared.name + "”";
  $("shareAbout").textContent = link
    ? (isProject
        ? "Open this link on another device to get a copy there. Anyone else with the link can do the same."
        : "Anyone with this link can open and edit their own copy.") +
      " Yours stays the same. If you change this " +
      kind(shared, isProject) +
      " later, share a new link."
    : "This " +
      kind(shared, isProject) +
      " can’t be shared as a link, usually because it has too much detail. Save it to a file and send that instead. To open it, choose Open file on the Projects page.";
  $("shareLink").value = link ?? "";
  $("shareLink").hidden = $("copyLink").hidden = !link;
  $("shareLong").hidden = !link || link.length <= longLength;
  $("shareStatus").textContent = "";
  $("saveShared").classList.toggle("primary", !link);
  $("copyLink").onclick = async () => {
    // Clear it first, so that copying again is announced again.
    $("shareStatus").textContent = "";
    try {
      await navigator.clipboard.writeText(link);
      $("shareStatus").textContent = "Link copied.";
    } catch {
      $("shareLink").select();
      $("shareStatus").textContent =
        "Couldn’t copy the link. Copy the selected text instead.";
    }
  };
  const json = JSON.stringify(shared),
    type = "application/json",
    name = shared.name + ".gridstow";
  $("saveShared").onclick = () =>
    downloadBlob(new Blob([json], { type }), name);
  const data = link
    ? { title: shared.name, url: link }
    : { files: [new File([json], name, { type })] };
  $("sendShared").hidden = !navigator.canShare?.(data);
  $("sendShared").onclick = () => send(data);
  $("shareDesign").showModal();
  $(link ? "copyLink" : "saveShared").focus();
}
$("shareLink").onfocus = () => $("shareLink").select();
$("closeShare").onclick = () => $("shareDesign").close();

// Show what a link holds before saving anything. Resolves to true to open it.
export function offerShared(shared, isProject = false) {
  const { name, parts, arrangements } = shared;
  // A project is pictured by its first layout that has a baseplate.
  const layout = isProject
    ? arrangements.find(({ plate }) => plate)
    : arrangements[0];
  const dialog = $("openShared");
  const picture = $("sharedPicture");
  const subject = layout ? layoutSubject(layout, parts) : parts[0];
  picture.dataset.fallback = partIcon(
    layout || !parts.length ? "Baseplate" : parts[0].type,
  );
  $("sharedTitle").textContent =
    "Open a shared " + kind(shared, isProject) + "?";
  $("sharedName").textContent = name;
  $("sharedInfo").textContent = isProject
    ? ["Project", plural(parts.length, "part")]
        .concat(
          arrangements.length ? plural(arrangements.length, "layout") : [],
        )
        .join(" · ")
    : layout
      ? "Layout · " + plural(layout.items.length, "part")
      : parts[0].type;
  dialog.returnValue = "";
  dialog.showModal();
  if (subject) watchThumbnail(picture, subject);
  else picture.src = picture.dataset.fallback;
  return new Promise((resolve) => {
    dialog.onclose = () => resolve(dialog.returnValue === "open");
  });
}
