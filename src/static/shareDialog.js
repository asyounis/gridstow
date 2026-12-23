// The two windows for share links: one to copy a link, one to accept a design
// that came with one.
import { layoutSubject } from "./arrangement.js";
import { partIcon } from "./partCards.js";
import { downloadBlob } from "./print.js";
import { longLength, writeHash } from "./share.js";
import { watchThumbnail } from "./thumbnails.js";

const $ = (id) => document.getElementById(id);
const kind = ({ arrangements }) => (arrangements.length ? "layout" : "part");

// Offer a link to a shared part or layout, or a file if it is too detailed.
export async function shareDesign(shared) {
  const address = new URL("./", location.href);
  let hash = null;
  try {
    hash = await writeHash(shared);
  } catch {
    // Older browsers can't compress a link. A file still works.
  }
  const link = hash && address.href + hash;
  $("shareTitle").textContent = "Share “" + shared.name + "”";
  $("shareAbout").textContent = link
    ? "Anyone with this link can open and edit their own copy. Yours stays the same. If you change this " +
      kind(shared) +
      " later, share a new link."
    : "This " +
      kind(shared) +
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
  $("saveShared").onclick = () =>
    downloadBlob(
      new Blob([JSON.stringify(shared)], { type: "application/json" }),
      shared.name + ".gridstow",
    );
  $("shareDesign").showModal();
  $(link ? "copyLink" : "saveShared").focus();
}
$("shareLink").onfocus = () => $("shareLink").select();
$("closeShare").onclick = () => $("shareDesign").close();

// Show what a link holds before saving anything. Resolves to true to open it.
export function offerShared(shared) {
  const { name, parts, arrangements } = shared;
  const [layout] = arrangements;
  const dialog = $("openShared");
  const picture = $("sharedPicture");
  const subject = layout ? layoutSubject(layout, parts) : parts[0];
  picture.dataset.fallback = partIcon(layout ? "Baseplate" : parts[0].type);
  $("sharedTitle").textContent = "Open a shared " + kind(shared) + "?";
  $("sharedName").textContent = name;
  const count = layout?.items.length;
  $("sharedInfo").textContent = layout
    ? "Layout · " + count + (count === 1 ? " part" : " parts")
    : parts[0].type;
  dialog.returnValue = "";
  dialog.showModal();
  watchThumbnail(picture, subject);
  return new Promise((resolve) => {
    dialog.onclose = () => resolve(dialog.returnValue === "open");
  });
}
