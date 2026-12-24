// Projects: the list on the start page, the sidebar of the open project, and
// saving. Local projects live in the browser's database, and others in Google
// Drive. Both hold the format of projectFormat.js.
import { element, plural } from "./elements.js";
import {
  watchThumbnail,
  updateThumbnail,
  resetThumbnails,
} from "./thumbnails.js";
import { focusOn, pageTop, recoverFocus } from "./access.js";
import {
  createHistory,
  historyKey,
  share,
  viewAfter,
  watchActions,
} from "./history.js";
import { database, keepStorage } from "./database.js";
import * as drive from "./drive.js";
import { readCollection, readFile } from "./projectFormat.js";
import { downloadBlob } from "./print.js";
import { pickModels } from "./modelPicker.js";
import { pla } from "./filaments.js";
import { confirmAction } from "./confirm.js";
import { rename, finishRename, renameEntry } from "./rename.js";
import { arranger } from "./arrange.js";
import { layoutSubject } from "./arrangement.js";
import {
  applySettings,
  current,
  defaults,
  follow,
  fresh,
} from "./projectSettings.js";
import { settingsPanel } from "./settingsPanel.js";
import { openFitTest } from "./fitTest.js";
import { partCards, partIcon } from "./partCards.js";
import { freeName } from "./library/catalog.js";
import { saveToLibrary } from "./library/mine.js";
import { openLibrary } from "./library/popup.js";
import {
  isShared,
  isSharedProject,
  readHash,
  sharedLayout,
  sharedPart,
  sharedProject,
} from "./share.js";
import { offerShared, shareDesign } from "./shareDialog.js";

const $ = (id) => document.getElementById(id);
const colors = Object.values(pla);
const openDatabase = database("gridstow", "projects");
// Run one operation on the project database. `expected` is the version the
// caller last saw.
async function storage(method, value, expected) {
  const db = await openDatabase();
  // Ask when a project is new, not on every save.
  if (method === "put" && !expected) keepStorage();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      "projects",
      method === "getAll" ? "readonly" : "readwrite",
    );
    const store = tx.objectStore("projects");
    let request, conflict;
    // Check the revision and write in the same transaction. A second tab
    // may have edited or moved this project while the dashboard was open.
    if (expected) {
      const current = store.get(expected.id);
      current.onsuccess = () => {
        if (!current.result || current.result.modified !== expected.modified) {
          conflict = Error(
            "The local project changed in another tab. Save a copy or reload.",
          );
          tx.abort();
        } else request = store[method](value);
      };
    } else
      request = method === "getAll" ? store.getAll() : store[method](value);
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(conflict ?? tx.error);
  });
}

function action(label, fn) {
  const button = element("button", label);
  button.onclick = fn;
  return button;
}
function parse(data) {
  return readCollection(data, colors);
}
// Download a project as a file.
function backup(project) {
  downloadBlob(
    new Blob([JSON.stringify(project)], { type: "application/json" }),
    project.name + ".gridstow",
  );
}
function local(project) {
  return { id: crypto.randomUUID(), modified: Date.now(), project };
}
async function cloud(project) {
  const link = await drive.upload(project);
  return { id: link.id, project, link };
}
async function load(entry) {
  const data = entry.link ? await drive.download(entry.link) : entry.project;
  return { ...entry, project: parse(data) };
}
// Save over an existing project and record its new revision on the entry.
async function write(entry, project) {
  if (entry.link) {
    entry.link = await drive.upload(project, entry.link);
    entry.modified = Date.now();
  } else {
    const modified = Math.max(entry.modified + 1, Date.now());
    await storage("put", { id: entry.id, modified, project }, entry);
    entry.modified = modified;
  }
}
function edited(entry) {
  return new Date(entry.modified).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}
function locationName(entry) {
  return entry.link ? "Google Drive" : "Local";
}
const count = (n) => plural(n, "part");

function layoutInfo({ plate, items }) {
  return plate ? count(items.length) : "No baseplate yet";
}

export function projects(snapshot, restore) {
  let active,
    selected = -1,
    arranging = -1,
    last,
    busy = false,
    running = Promise.resolve(),
    renaming = Promise.resolve();
  const dialog = $("library");
  const list = $("projectList");
  const status = $("projectStatus");
  const timeline = createHistory();
  const actions = watchActions(timeline, document);
  function connection() {
    const connected = drive.connected();
    $("driveInfo").textContent = connected
      ? "Google Drive · My Drive / Gridstow"
      : drive.configured
        ? "Connect Drive to see projects from other devices."
        : "Google Drive is unavailable on this site.";
    $("connectDrive").hidden = connected || !drive.configured;
    $("refreshDrive").hidden = $("disconnectDrive").hidden = !connected;
    const option = $("destination").options[1];
    option.disabled = !connected;
    option.hidden = !drive.configured;
    option.textContent = connected
      ? "Google Drive · Gridstow"
      : "Google Drive · Connect first";
  }
  function run(fn) {
    if (!busy) running = perform(fn);
    return running;
  }
  async function perform(fn) {
    finishRename();
    const from = document.activeElement;
    const row = from.closest(".projectRow")?.dataset.id;
    let notice;
    busy = true;
    status.textContent = $("createError").textContent = "";
    $("dashboard").inert = $("createProject").inert = true;
    try {
      await renaming;
      notice = await fn();
    } catch (error) {
      // Messages inside an inert section are not read out.
      $("dashboard").inert = $("createProject").inert = false;
      (dialog.open ? $("createError") : status).textContent = error.message;
    } finally {
      connection();
      busy = false;
      $("dashboard").inert = $("createProject").inert = false;
      $("announcer").textContent = typeof notice === "string" ? notice : "";
      // The list is rebuilt, so look for the same button in the same row.
      if (from !== document.body)
        recoverFocus(
          from,
          row &&
            [...list.querySelectorAll("button")].find(
              (button) =>
                button.textContent === from.textContent &&
                button.closest(".projectRow").dataset.id === row,
            ),
          $("dashboard").querySelector("h1"),
        );
    }
  }
  dialog.oncancel = (e) => {
    if (busy) e.preventDefault();
  };
  async function move(entry) {
    const remote = !!entry.link;
    if (
      !(await confirmAction({
        title: 'Move "' + entry.name + (remote ? '" to local?' : '" to Drive?'),
        message: remote
          ? "The project is saved in this browser and the Drive file goes to Trash."
          : "The project is saved to Google Drive and the browser copy is removed.",
        action: remote ? "Move to local" : "Move to Drive",
      }))
    )
      return;
    const { project } = await load(entry);
    if (remote) await storage("put", local(project));
    else await cloud(project);
    try {
      if (remote) await drive.trash(entry.link);
      else await storage("delete", entry.id, entry);
    } catch (error) {
      await refresh();
      throw Error(
        "Destination saved. Could not remove the original. " + error.message,
      );
    }
    await refresh();
    return (
      "Moved “" + entry.name + "” to " + (remote ? "local." : "Google Drive.")
    );
  }
  function row(entry) {
    const div = element("div", "", "projectRow");
    div.dataset.id = entry.id;
    const title = action(entry.name, () =>
      run(async () => open(await load(entry))),
    );
    title.className = "openProject";
    const info = element("small", edited(entry));
    if (!entry.link)
      info.prepend(count(entry.project.parts?.length ?? 1) + " · ");
    title.append(info);
    div.append(title, element("span", locationName(entry), "badge"));
    const actions = element("div", "", "bar");
    // Update the row in place and leave the page usable while this saves.
    // Other actions wait for it, so the click that ends a rename still works.
    actions.append(
      action("Rename", () =>
        rename(title, "Project name", entry.name, (name) => {
          const label = title.firstChild;
          label.data = name;
          status.textContent = "";
          renaming = renaming.then(async () => {
            try {
              await renameEntry(entry, name, load, write);
              info.lastChild.data = edited(entry);
            } catch (error) {
              label.data = entry.name;
              status.textContent = error.message;
              connection();
            }
          });
        }),
      ),
    );
    if (drive.connected())
      actions.append(
        action(entry.link ? "Move to local" : "Move to Drive", () =>
          run(() => move(entry)),
        ),
      );
    actions.append(
      action("Save to file", () =>
        run(async () => backup((await load(entry)).project)),
      ),
      action("Share", () =>
        run(async () =>
          shareDesign(sharedProject((await load(entry)).project), true),
        ),
      ),
      action("Duplicate", () =>
        run(async () => {
          const { project } = await load(entry);
          project.name = project.name.slice(0, 75) + " copy";
          if (entry.link) await cloud(project);
          else await storage("put", local(project));
          await refresh();
          return "Duplicated as “" + project.name + "”.";
        }),
      ),
      action("Delete", () =>
        run(async () => {
          if (
            !(await confirmAction({
              title: 'Delete "' + entry.name + '"?',
              message: entry.link
                ? "The file moves to Trash in Google Drive."
                : "The project is removed from this browser. This can't be undone.",
              action: "Delete project",
            }))
          )
            return;
          if (entry.link) await drive.trash(entry.link);
          else await storage("delete", entry.id, entry);
          await refresh();
          return "Deleted “" + entry.name + "”.";
        }),
      ),
    );
    div.append(actions);
    return div;
  }
  async function refresh() {
    list.replaceChildren();
    $("emptyProjects").hidden = true;
    let entries = [];
    try {
      entries = (await storage("getAll")).map(({ id, modified, project }) => ({
        id,
        modified,
        project,
        name: project.name,
      }));
    } catch {
      status.textContent =
        "Local storage unavailable. Check browser permissions.";
    }
    if (drive.connected()) {
      try {
        for (const file of await drive.driveFiles())
          entries.push({
            id: file.id,
            name: file.name.slice(0, -9),
            modified: Date.parse(file.modifiedTime),
            link: drive.reference(file),
          });
      } catch (error) {
        status.textContent = error.message;
      }
    }
    entries.sort((a, b) => b.modified - a.modified);
    list.replaceChildren(...entries.map(row));
    $("emptyProjects").hidden = !!entries.length;
    return entries;
  }

  // Serialize writes so each Drive upload uses the previous response's version.
  let dirty = false,
    writing,
    timer;
  function saved() {
    $("saveState").textContent = "Saved · " + locationName(active);
    $("saveError").hidden = true;
  }
  async function drain() {
    while (dirty) {
      dirty = false;
      const project = structuredClone(active.project);
      try {
        await write(active, project);
      } catch (error) {
        dirty = true;
        $("saveState").textContent = "Unsaved";
        $("saveError").hidden = false;
        $("saveError").querySelector("p").textContent = error.message;
        return false;
      }
    }
    saved();
    return true;
  }
  function flush() {
    clearTimeout(timer);
    if (!writing)
      writing = drain().finally(() => {
        writing = null;
      });
    return writing;
  }
  function save() {
    timeline.record(active.project);
    showHistory();
    dirty = true;
    $("saveState").textContent = "Saving…";
    clearTimeout(timer);
    if (active.link) timer = setTimeout(flush, 650);
    else flush();
  }
  function showHistory() {
    $("undo").disabled = !timeline.canUndo;
    $("redo").disabled = !timeline.canRedo;
  }
  function travel(direction) {
    if (!active || busy || actions.held() || $("workspace").inert) return;
    finishRename();
    changed();
    const next = timeline[direction]();
    if (!next) return;
    const from = document.activeElement;
    const before = active.project;
    const project = (active.project = share(before, next));
    const was = before.parts[selected],
      layout = arranging;
    const view = viewAfter(before, project, { part: was?.id, layout });
    const index = project.parts.findIndex((part) => part.id === view.part);
    const part = project.parts[index];
    const resettled = project.settings !== before.settings;
    if (resettled) {
      for (const key of Object.keys(current)) delete current[key];
      Object.assign(
        current,
        structuredClone({ ...defaults, ...project.settings }),
      );
      settings.reset();
    }
    const notice = direction === "undo" ? "Undone." : "Redone.";
    const scroll = $("design").scrollTop;
    const same = was && was.id === part?.id;
    if (view.layout >= 0 && view.layout === layout) {
      render();
      drawer.restored(project.arrangements[layout], project.parts, notice);
    } else if (
      !resettled &&
      view.layout < 0 &&
      layout < 0 &&
      (same
        ? was.design === part.design && was.print === part.print
        : !was && !part)
    ) {
      // Only names changed, so leave the editor and its camera alone.
      selected = index;
      if (part) last = JSON.stringify(snapshot(part.name));
      render();
    } else {
      const object = same ? $("objects").value : "0";
      reopen(index, view.layout, same);
      if (object && object !== "0" && part.type === "Cutout") {
        const list = $("objects"),
          { value } = list;
        list.value = object;
        // The object or group may be gone now.
        if (list.selectedIndex < 0) list.value = value;
        else list.onchange({ target: list });
      }
    }
    if (same) $("design").scrollTop = scroll;
    save();
    if (arranging < 0) $("announcer").textContent = notice;
    recoverFocus(from, $(direction), $("undo"), $("redo"));
  }
  $("undo").onclick = () => travel("undo");
  $("redo").onclick = () => travel("redo");
  document.addEventListener("keydown", (e) => {
    const direction = historyKey(e);
    if (!direction || !active || document.querySelector("dialog[open]")) return;
    // Fields undo what was just typed in them.
    if (actions.typing(e.target)) return;
    e.preventDefault();
    travel(direction);
  });
  if (/Mac|iPhone|iPad/.test(navigator.platform)) {
    $("undo").title = "Undo (⌘Z)";
    $("redo").title = "Redo (⇧⌘Z)";
  }
  function refreshLayout(index) {
    const { arrangements, parts } = active.project;
    const row = $("arrangements").children[index];
    row.querySelector("small").textContent = layoutInfo(arrangements[index]);
    updateThumbnail(
      row.querySelector("img"),
      layoutSubject(arrangements[index], parts),
    );
  }
  function changed() {
    if (!active || selected < 0) return;
    const parts = active.project.parts;
    const part = snapshot(parts[selected].name);
    const json = JSON.stringify(part);
    if (json === last) return;
    last = json;
    parts[selected] = { ...structuredClone(part), id: parts[selected].id };
    updateThumbnail(
      $("parts").children[selected].querySelector("img"),
      parts[selected],
    );
    const { id } = parts[selected];
    active.project.arrangements.forEach((layout, index) => {
      if (layout.plate === id || layout.items.some((item) => item.part === id))
        refreshLayout(index);
    });
    settings.sync();
    save();
  }
  // Update names without rebuilding the list, so a click on another part
  // still lands when it is also what ends a rename.
  function showNames() {
    const { name, parts } = active.project;
    $("projectTitle").textContent = name;
    $("projectTitle").setAttribute("aria-label", "Rename project " + name);
    document.title = name + " · Grid Stow";
    $("partName").textContent = parts[selected]?.name ?? "";
    $("editPartName").setAttribute(
      "aria-label",
      "Rename part " + $("partName").textContent,
    );
    const { arrangements } = active.project;
    const current = arrangements[arranging]?.name ?? "";
    $("railName").textContent = parts[selected]?.name ?? current;
    $("railProject").textContent = name;
    $("arrangementName").textContent = current;
    $("editArrangementName").setAttribute(
      "aria-label",
      "Rename layout " + current,
    );
    [...$("arrangements").children].forEach((row, index) => {
      row.querySelector(".layoutButton span").firstChild.data =
        arrangements[index].name;
    });
    [...$("parts").children].forEach((row, index) => {
      const { name } = parts[index];
      row.querySelector(".partButton span").firstChild.data = name;
      row
        .querySelector(".rowRename")
        ?.setAttribute("aria-label", "Rename part " + name);
    });
  }
  // On a small screen the sidebar sits above the editor, so it folds into one
  // bar while something is open.
  let unfolded = false;
  function fold() {
    const open = selected >= 0 || arranging >= 0;
    $("railBar").hidden = !open;
    $("rail").classList.toggle("folded", open && !unfolded);
    $("rail").classList.toggle("unfolded", open && unfolded);
    $("railToggle").setAttribute("aria-expanded", unfolded);
  }
  $("railToggle").onclick = () => {
    unfolded = !unfolded;
    fold();
    scrollTo(0, 0);
  };
  $("railClose").onclick = () => select(-1);
  function render() {
    const { parts } = active.project;
    fold();
    $("locationName").textContent = locationName(active);
    $("partsTitle").textContent = "Parts (" + parts.length + ")";
    $("downloadModels").hidden = !parts.length;
    resetThumbnails();
    const tools = $("partTools");
    tools.hidden = selected < 0;
    $("rail").append(tools);
    $("parts").replaceChildren(
      ...parts.map((part, index) => {
        const row = element("div", "", "partRow");
        const button = action("", () => {
          select(index);
          timeline.settle();
        });
        button.className = "partButton";
        const img = new Image();
        img.alt = "";
        img.dataset.fallback = partIcon(part.type);
        watchThumbnail(img, part);
        const label = element("span", part.name);
        label.append(element("small", part.type));
        button.append(img, label);
        button.setAttribute("aria-pressed", index === selected);
        row.append(button);
        if (index === selected) row.append(tools);
        else {
          const edit = action("", () => renameRow(index));
          edit.className = "rowRename";
          edit.title = "Rename part";
          edit.append($("editPartName").querySelector("i").cloneNode(true));
          row.append(edit);
        }
        return row;
      }),
    );
    const layoutTools = $("layoutTools");
    layoutTools.hidden = arranging < 0;
    $("rail").append(layoutTools);
    $("arrangements").replaceChildren(
      ...active.project.arrangements.map((layout, index) => {
        const row = element("div", "", "layoutRow");
        const button = action("", () => {
          arrange(index);
          timeline.settle();
        });
        button.className = "layoutButton";
        const img = new Image();
        img.alt = "";
        img.dataset.fallback = partIcon("Baseplate");
        watchThumbnail(img, layoutSubject(layout, parts));
        const label = element("span", layout.name);
        label.append(element("small", layoutInfo(layout)));
        button.append(img, label);
        button.setAttribute("aria-pressed", index === arranging);
        row.append(button);
        if (index === arranging) row.append(layoutTools);
        return row;
      }),
    );
    showNames();
    settings.sync();
    if (!steady && (selected >= 0 || arranging >= 0))
      (selected >= 0 ? tools : layoutTools).parentElement.scrollIntoView({
        block: "nearest",
        inline: "nearest",
      });
  }
  // Opening or closing something rebuilds the sidebar and swaps the page.
  let steady = false;
  function focusCurrent() {
    if (steady) return;
    const el =
      arranging >= 0
        ? $("arrangements").children[arranging].querySelector(".layoutButton")
        : selected >= 0
          ? $("parts").children[selected].querySelector(".partButton")
          : $("emptyParts").querySelector("h1");
    focusOn(el.checkVisibility() ? el : $("railToggle"));
    pageTop();
  }
  // `added` is a new part to append: a type, and a name and design if it comes
  // from the library. The user's own parts also have a `unit` and `print`.
  function select(index, added, in3d) {
    finishRename();
    if (!steady) unfolded = false;
    changed();
    selected = arranging = -1;
    drawer.close();
    const parts = active.project.parts;
    $("emptyParts").hidden = index >= 0;
    $("partNote").textContent = "";
    // Library parts follow the project settings like any new part. The user's
    // own parts keep the magnets and height that were set on the part itself.
    const adapt = added?.print ? follow : fresh;
    restore(
      structuredClone(
        added?.design
          ? { ...added, design: adapt(added.type, added.design) }
          : (added ?? parts[index]),
      ),
      in3d,
    );
    if (added) {
      let name = added.name && freeName(added.name, parts);
      for (let i = 1; !name; i++)
        if (!parts.some((p) => p.name === added.type + " " + i))
          name = added.type + " " + i;
      parts.push({
        ...structuredClone(snapshot(name)),
        id: crypto.randomUUID(),
      });
      save();
    }
    selected = index;
    if (index >= 0) last = JSON.stringify(snapshot(parts[index].name));
    render();
    focusCurrent();
  }
  // Load a part or layout again after the project changed underneath it, without
  // saving the editor's old values first or taking the focus. `keep` stays on
  // the same page of the editor.
  function reopen(index, layout, keep) {
    const printing =
      keep && $("steps").children[1].getAttribute("aria-pressed") === "true";
    const in3d = keep && $("cutView").textContent === "Edit tray";
    selected = -1;
    steady = true;
    try {
      if (layout >= 0) arrange(layout);
      else select(index, undefined, in3d);
      // The button is disabled until the preview is built again.
      if (index >= 0 && printing) $("steps").children[1].onclick();
    } finally {
      steady = false;
    }
  }
  const settings = settingsPanel(
    () => active?.project.parts ?? [],
    (changes, all) => {
      finishRename();
      changed();
      const { project } = active;
      Object.assign(current, structuredClone(changes));
      project.settings = structuredClone({ ...current });
      // Cached sizes and pictures belong to the old part objects.
      project.parts = applySettings(project.parts, current, all);
      reopen(selected, arranging, true);
      save();
    },
  );
  const drawer = arranger(
    () => {
      refreshLayout(arranging);
      save();
    },
    () => select(active.project.parts.length, { type: "Baseplate" }),
    (id) => {
      select(active.project.parts.findIndex((part) => part.id === id));
      timeline.settle();
    },
    (design, unit) => {
      const layout = arranging,
        { parts } = active.project;
      select(parts.length, { type: "Baseplate", design, unit });
      arrange(layout);
      return parts.at(-1).id;
    },
  );
  function arrange(index) {
    select(-1);
    arranging = index;
    $("emptyParts").hidden = true;
    render();
    focusCurrent();
    const { arrangements, parts } = active.project;
    drawer.open(arrangements[index], parts);
  }
  function addArrangement(arrangement) {
    const { arrangements } = active.project;
    arrangements.push(arrangement);
    arrange(arrangements.length - 1);
    save();
  }
  $("newArrangement").onclick = () => {
    const { arrangements } = active.project;
    let i = 1;
    while (arrangements.some((a) => a.name === "Layout " + i)) i++;
    addArrangement({ name: "Layout " + i, plate: null, items: [] });
  };
  $("copyArrangement").onclick = () => {
    const copy = structuredClone(active.project.arrangements[arranging]);
    copy.name = copy.name.slice(0, 75) + " copy";
    addArrangement(copy);
  };
  $("deleteArrangement").onclick = async () => {
    const { arrangements } = active.project;
    if (
      !(await confirmAction({
        title: 'Delete "' + arrangements[arranging].name + '"?',
        message: "Its parts stay in the project.",
        action: "Delete layout",
      }))
    )
      return;
    arrangements.splice(arranging, 1);
    select(-1);
    save();
  };
  $("shareArrangement").onclick = () => {
    finishRename();
    const { arrangements, parts, settings } = active.project;
    shareDesign(sharedLayout(arrangements[arranging], parts, settings));
  };
  $("closeArrangement").onclick = () => select(-1);
  function renameLayout(target) {
    const layout = active.project.arrangements[arranging];
    rename(target, "Layout name", layout.name, (name) => {
      layout.name = name;
      showNames();
      save();
    });
  }
  $("editArrangementName").onclick = () =>
    renameLayout($("editArrangementName"));
  $("renameArrangement").onclick = () =>
    renameLayout(
      $("arrangements").children[arranging].querySelector(".layoutButton span"),
    );
  function open(record, push = true) {
    active = record;
    Object.assign(current, defaults, record.project.settings);
    settings.reset();
    if (push)
      history.pushState({ project: record.id, drive: !!record.link }, "");
    dialog.close();
    $("home").hidden = true;
    $("workspace").hidden =
      $("projects").hidden =
      $("historyTools").hidden =
        false;
    select(-1);
    timeline.reset(record.project);
    showHistory();
    $("rail").scrollTop = 0;
    saved();
  }
  async function leave() {
    finishRename();
    changed();
    if (!(await flush())) {
      history.pushState({ project: active.id, drive: !!active.link }, "");
      return;
    }
    resetThumbnails();
    active = null;
    selected = arranging = -1;
    drawer.close();
    restore(null);
    $("workspace").hidden =
      $("projects").hidden =
      $("historyTools").hidden =
        true;
    timeline.reset(null);
    $("home").hidden = false;
    $("saveState").textContent = "";
    document.title = "Grid Stow";
    await refresh();
  }
  $("projects").onclick = () => history.back();
  history.replaceState(null, "");
  window.addEventListener("popstate", ({ state }) => {
    document.querySelectorAll("dialog[open]").forEach((d) => d.close());
    if (active && !state?.project) {
      $("workspace").inert = true;
      run(leave).finally(() => {
        $("workspace").inert = false;
      });
    } else if (!active && state?.project)
      run(async () => {
        const entry = (await refresh()).find(
          (e) => e.id === state.project && !!e.link === state.drive,
        );
        if (entry) open(await load(entry), false);
        else history.replaceState(null, "");
      });
  });
  window.addEventListener("beforeunload", (e) => {
    if (dirty || writing) {
      e.preventDefault();
      e.returnValue = true;
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && dirty) flush();
  });
  $("retry").onclick = flush;
  $("recover").onclick = async () => {
    if (writing) return;
    clearTimeout(timer);
    const record = local(structuredClone(active.project));
    $("workspace").inert = true;
    try {
      await storage("put", record);
      active = record;
      history.replaceState({ project: record.id, drive: false }, "");
      dirty = false;
      saved();
      // The drawer view edits the project it was opened with.
      if (arranging >= 0) arrange(arranging);
      else render();
    } catch (error) {
      $("saveError").querySelector("p").textContent = error.message;
    } finally {
      $("workspace").inert = false;
    }
  };
  for (const [type, id] of Object.entries(partCards))
    $(id).onclick = () => select(active.project.parts.length, { type });
  $("addFromLibrary").onclick = () =>
    // Library parts are ready to print, so show them in 3D first.
    openLibrary(
      ({ type, name, design, unit, print }) =>
        select(
          active.project.parts.length,
          { type, name, design, unit, print },
          true,
        ),
      focusCurrent,
    );
  $("openFitTest").onclick = openFitTest;
  $("closePart").onclick = () => select(-1);
  $("projectTitle").onclick = $("renameProject").onclick = () => {
    const { project } = active;
    rename($("projectTitle"), "Project name", project.name, (name) => {
      project.name = name;
      showNames();
      save();
    });
  };
  function renamePart(index, target) {
    const part = active.project.parts[index];
    rename(target, "Part name", part.name, (name) => {
      changed();
      active.project.parts[index].name = name;
      if (index === selected) last = JSON.stringify(snapshot(name));
      showNames();
      drawer.renamed();
      save();
    });
  }
  function renameRow(index) {
    renamePart(
      index,
      $("parts").children[index].querySelector(".partButton span"),
    );
  }
  $("editPartName").onclick = () => renamePart(selected, $("editPartName"));
  $("renamePart").onclick = () => renameRow(selected);
  $("copyPart").onclick = () => {
    changed();
    const parts = active.project.parts;
    const part = {
      ...structuredClone(parts[selected]),
      id: crypto.randomUUID(),
    };
    part.name = part.name.slice(0, 75) + " copy";
    parts.push(part);
    select(parts.length - 1);
    save();
  };
  $("savePart").onclick = async () => {
    finishRename();
    changed();
    const part = active.project.parts[selected];
    const note = $("partNote");
    note.textContent = "";
    let message;
    try {
      message = await saveToLibrary(part);
    } catch (error) {
      message = error.message;
    }
    // Another part may be open by now.
    if (active?.project.parts[selected]?.id === part.id)
      note.textContent = message ?? "";
  };
  $("sharePart").onclick = () => {
    finishRename();
    changed();
    const { parts, settings } = active.project;
    shareDesign(sharedPart(parts[selected], settings));
  };
  $("deletePart").onclick = async () => {
    const { parts, arrangements } = active.project;
    const { id, name } = parts[selected];
    const used = arrangements.filter(
      (a) => a.plate === id || a.items.some((item) => item.part === id),
    );
    if (
      !(await confirmAction({
        title: 'Delete "' + name + '"?',
        message:
          "The part is removed from this project" +
          (used.length
            ? " and from " + used.map((a) => '"' + a.name + '"').join(", ")
            : "") +
          ".",
        action: "Delete part",
      }))
    )
      return;
    parts.splice(selected, 1);
    for (const a of used) {
      if (a.plate === id) a.plate = null;
      a.items = a.items.filter((item) => item.part !== id);
    }
    const next = Math.min(selected, parts.length - 1);
    selected = -1;
    select(next);
    save();
  };
  $("shareProject").onclick = () => {
    finishRename();
    changed();
    shareDesign(sharedProject(active.project), true);
  };
  $("downloadProject").onclick = () => {
    changed();
    backup(active.project);
  };
  $("downloadModels").onclick = () => {
    finishRename();
    changed();
    pickModels(
      active.project,
      [...$("parts").querySelectorAll(".partButton img")].map((img) => img.src),
    );
  };
  $("firstProject").onclick = $("newProject").onclick = () => {
    $("createProject").reset();
    $("createError").textContent = "";
    dialog.showModal();
    $("projectName").focus();
  };
  $("cancelCreate").onclick = () => dialog.close();
  $("createProject").onsubmit = (e) => {
    e.preventDefault();
    run(async () => {
      const name = $("projectName").value.trim();
      if (!name) throw Error("Enter a project name.");
      const project = { version: 2, name, parts: [], arrangements: [] };
      if ($("destination").value === "drive") open(await cloud(project));
      else {
        const record = local(project);
        await storage("put", record);
        open(record);
      }
    });
  };
  $("importProject").onclick = () => $("projectFile").click();
  $("projectFile").onchange = (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (file)
      run(async () => {
        const record = local(readFile(await file.text(), colors));
        await storage("put", record);
        open(record);
      });
  };
  $("connectDrive").onclick = () =>
    run(async () => {
      await drive.connect();
      await refresh();
    });
  $("refreshDrive").onclick = () => run(refresh);
  $("disconnectDrive").onclick = () =>
    run(async () => {
      drive.disconnect();
      await refresh();
    });
  // Opening a link saves a separate project, so it can't change anything here.
  async function openLink() {
    if (!isShared(location.hash)) return;
    // The list may be loading, or a project may be saving before it closes.
    while (busy) await running;
    if (active || !isShared(location.hash)) return;
    const { hash, pathname, search } = location;
    // Take the design out of the address, so a reload doesn't ask again.
    history.replaceState(null, "", pathname + search);
    let shared;
    try {
      shared = await readHash(hash, colors);
    } catch (error) {
      status.textContent = error.message;
      return;
    }
    const isProject = isSharedProject(hash);
    if (!(await offerShared(shared, isProject)) || active) return;
    await run(async () => {
      const record = local(shared);
      await storage("put", record);
      open(record);
      if (isProject) return;
      if (shared.arrangements.length) arrange(0);
      else select(0);
    });
  }
  // A link pasted into an open tab only changes the end of the address.
  window.addEventListener("hashchange", openLink);
  connection();
  run(refresh);
  openLink();
  return { changed };
}
