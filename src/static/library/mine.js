// "My library": the user's own parts in the library popup.
import * as drive from "../drive.js";
import { recoverFocus } from "../access.js";
import { job } from "../api.js";
import { plateLayout } from "../baseplate.js";
import { pla } from "../colors.js";
import { confirmAction } from "../confirm.js";
import { downloadBlob } from "../print.js";
import { rename } from "../rename.js";
import {
  extension,
  importing,
  kept,
  libraryFile,
  libraryName,
  readLibraryFile,
  saving,
} from "./saved.js";
import { all, put, removePart, renamePart, sync } from "./store.js";

const $ = (id) => document.getElementById(id);
const colors = Object.values(pla);
const group = { id: "mine", name: libraryName };
export const mine = { id: "mine", name: libraryName, groups: [group] };

// What a part takes up, for its card and the filters. It is measured once, when
// the part is saved, because cutouts need the layout engine for it.
async function measure({ type, design }) {
  const units = (mm) => +(mm / 7).toFixed(1);
  if (type === "Box" || type === "Riser")
    return { cells: [design.width, design.depth], units: units(design.bodyMM) };
  if (type === "Baseplate") {
    const { width, depth } = plateLayout(design);
    return { cells: [width, depth] };
  }
  if (!design.items.length) return;
  try {
    const { cols, rows, height } = await job(
      "layout",
      { cutout: design, pack: false },
      "measure",
    );
    return { cells: [cols, rows], units: units(height) };
  } catch {
    // The card leaves the size out.
  }
}

const stacks = ({ type, design }) =>
  type === "Baseplate"
    ? undefined
    : type === "Box"
      ? design.stackable
      : type === "Riser" || (design.lip && !design.insert);

// Library items for the popup. A part that didn't change keeps its item, and so
// its picture.
let items = new Map();
export async function myItems() {
  const entries = kept(await all()).sort((a, b) =>
    a.part.name.localeCompare(b.part.name, undefined, { numeric: true }),
  );
  items = new Map(
    entries.map((entry) => {
      const old = items.get(entry.id);
      const { id, modified, size, part } = entry;
      return [
        id,
        old?.modified === modified
          ? old
          : {
              ...part,
              ...size,
              id,
              modified,
              part,
              stackable: stacks(part),
              detail: part.type,
              category: mine,
              group,
            },
      ];
    }),
  );
  return [...items.values()];
}

// Returns what to tell the user, or nothing if they cancelled.
export async function saveToLibrary(source) {
  const { same, replaces, entry } = saving(await all(), source, colors);
  if (same) return "Already in your library.";
  if (
    replaces &&
    !(await confirmAction({
      title: 'Replace "' + replaces.part.name + '" in your library?',
      message:
        "Your library already has a part with this name. To keep both, cancel and rename this part first.",
      action: "Replace",
    }))
  )
    return;
  const size = await measure(entry.part);
  await put([{ ...entry, ...(size ? { size } : {}) }]);
  try {
    await sync();
  } catch (error) {
    return "Saved in this browser, but not to Google Drive. " + error.message;
  }
  return "Saved to your library.";
}

let update, renamed;
const status = $("myLibraryStatus");
const syncButton = $("syncLibrary");
function showDrive(synced, message = "") {
  syncButton.hidden = synced || !drive.configured;
  status.textContent = [
    message,
    synced
      ? "Saved in this browser and Google Drive."
      : "Saved in this browser only.",
  ]
    .filter(Boolean)
    .join(" ");
}
// Bring in and send changes, then show where the library is.
async function exchange(message, create) {
  try {
    const synced = await sync(create);
    if (synced) await update();
    showDrive(synced, message);
  } catch (error) {
    showDrive(false, [message, error.message].filter(Boolean).join(" "));
  }
}
async function run(work) {
  try {
    await work();
  } catch (error) {
    status.textContent = error.message;
  }
}

// `onUpdate` shows the stored parts again. `onRename` changes one name in place,
// so that the click that ends a rename still lands on what it was aimed at.
export function setupMine(onUpdate, onRename) {
  update = onUpdate;
  renamed = onRename;
  $("exportLibrary").onclick = () =>
    run(async () =>
      downloadBlob(
        new Blob([JSON.stringify(libraryFile(kept(await all())))], {
          type: "application/json",
        }),
        libraryName + extension,
      ),
    );
  $("importLibrary").onclick = () => $("libraryFile").click();
  $("libraryFile").onchange = ({ target }) => {
    const [file] = target.files;
    target.value = "";
    if (!file) return;
    run(async () => {
      const { added, known } = importing(
        await all(),
        readLibraryFile(await file.text(), colors),
      );
      await put(added);
      await update();
      await exchange(
        `Added ${added.length} part${added.length === 1 ? "" : "s"}.` +
          (known
            ? ` ${known} ${known === 1 ? "was" : "were"} already in your library.`
            : ""),
      );
    });
  };
  syncButton.onclick = () =>
    run(async () => {
      syncButton.disabled = true;
      status.textContent = "Syncing with Google Drive…";
      try {
        if (!drive.connected()) await drive.connect();
        await exchange("", true);
      } finally {
        syncButton.disabled = false;
        recoverFocus(syncButton, $("importLibrary"));
      }
    });
}
export function openMine() {
  showDrive(false);
  return exchange();
}

export function cardTools(item) {
  const tools = document.createElement("div");
  tools.className = "picks";
  const add = (text, onclick) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text;
    button.onclick = onclick;
    tools.append(button);
    return button;
  };
  const label = (button) =>
    button.setAttribute("aria-label", button.textContent + " " + item.name);
  const edit = add("Rename", () =>
    rename(tools, "Part name", item.name, (name) =>
      run(async () => {
        // The card stays when the list reloads, and so does the focus on it.
        const old = item;
        item = { ...old, modified: await renamePart(old.id, name), name };
        items.set(item.id, item);
        [edit, remove].forEach(label);
        renamed(old, item);
        await exchange();
      }),
    ),
  );
  const remove = add("Delete", () =>
    run(async () => {
      if (
        !(await confirmAction({
          title: 'Delete "' + item.name + '" from your library?',
          message:
            "Projects that already use this part keep their copy. This can't be undone.",
          action: "Delete part",
        }))
      )
        return;
      await removePart(item.id);
      await update();
      $("libraryResults").focus();
      await exchange("Deleted “" + item.name + "”.");
    }),
  );
  [edit, remove].forEach(label);
  return tools;
}
