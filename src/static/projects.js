import * as drive from "./drive.js";
import { readProject } from "./projectFormat.js";
import { pla } from "./filaments.js";

const $ = (id) => document.getElementById(id);
const colors = Object.values(pla);
let database;
async function storage(method, value) {
  database ??= new Promise((resolve, reject) => {
    const open = indexedDB.open("gridstow", 1);
    open.onupgradeneeded = () =>
      open.result.createObjectStore("projects", { keyPath: "id" });
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  const db = await database;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      "projects",
      method === "getAll" ? "readonly" : "readwrite",
    );
    const store = tx.objectStore("projects");
    const request = method === "getAll" ? store.getAll() : store[method](value);
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}
function row(parent, name, detail, actions) {
  const div = document.createElement("div"),
    title = document.createElement("strong"),
    info = document.createElement("small");
  div.className = "projectRow";
  title.textContent = name;
  info.textContent = detail;
  title.append(info);
  div.append(title);
  for (const [label, action] of Object.entries(actions)) {
    const button = document.createElement("button");
    button.textContent = label;
    button.onclick = () => run(action);
    div.append(button);
  }
  parent.append(div);
}
const dialog = $("library");
function status(message, error = false) {
  $("projectStatus").textContent = message;
  $("projectStatus").classList.toggle("failed", error);
}
async function run(action) {
  $("projectActions").disabled = true;
  status("Working…");
  try {
    await action();
  } catch (error) {
    status(error.message, true);
  } finally {
    $("projectActions").disabled = false;
    $("connectDrive").hidden = drive.connected();
    $("drivePanel").hidden = !drive.connected();
  }
}
dialog.oncancel = (e) => {
  if ($("projectActions").disabled) e.preventDefault();
};
const limit = 20_000_000;
const date = (time) => new Date(time).toLocaleString();
export function projects(snapshot, restore, restorePrint) {
  const sessions = new Map();
  let active, last;
  function persist(record) {
    const write = storage("put", {
      id: record.id,
      modified: record.modified,
      project: record.project,
      link: record.link,
    });
    record.write = write;
    record.state = "saving";
    if (active === record) $("projects").dataset.state = "saving";
    write.then(
      () => {
        record.state = "saved";
        if (record === active && record.write === write)
          $("projects").dataset.state = "saved";
      },
      () => {
        record.state = "failed";
        if (record === active && record.write === write) {
          $("projects").dataset.state = "failed";
          status("Local save failed. Download a backup before leaving.", true);
        }
      },
    );
    return write;
  }
  function changed() {
    if (!active) return;
    const project = snapshot(active.project.name);
    const json = JSON.stringify(project);
    if (json === last) return;
    last = json;
    active.project = structuredClone(project);
    active.modified = Date.now();
    persist(active);
  }
  function begin(type) {
    active = sessions.get(type);
    if (!active) {
      const project = structuredClone(snapshot("Untitled " + type));
      active = { id: crypto.randomUUID(), project };
      sessions.set(type, active);
    }
    restorePrint(active.project.print);
    last = JSON.stringify(snapshot(active.project.name));
    $("projects").dataset.state = active.state ?? "";
  }
  function open(record) {
    const project = readProject(record.project, colors);
    active = null;
    record.state = "saved";
    sessions.set(project.type, record);
    restore(project);
    dialog.close();
  }
  function copy(project, link) {
    const record = {
      id: crypto.randomUUID(),
      project,
      modified: Date.now(),
      link,
    };
    open(record);
    return persist(record);
  }
  async function local() {
    const list = $("localFiles");
    const files = await storage("getAll");
    list.textContent = files.length
      ? ""
      : "Your first edit will save a project here.";
    for (const record of files.sort((a, b) => b.modified - a.modified)) {
      const { project, id, modified } = record;
      row(list, project.name, project.type + " · " + date(modified), {
        Open: () => open(record),
        Duplicate: () =>
          copy({ ...project, name: project.name.slice(0, 75) + " copy" }),
        Delete: async () => {
          if (!confirm('Delete "' + project.name + '" from this browser?'))
            return status("");
          await storage("delete", id);
          if (sessions.get(project.type)?.id === id) {
            sessions.delete(project.type);
            if (active?.id === id) {
              begin(project.type);
              $("projectName").value = active.project.name;
            }
          }
          await local();
          status("Deleted locally. Drive files are unchanged.");
        },
      });
    }
  }
  async function remote() {
    const list = $("driveFiles");
    list.replaceChildren();
    const files = await drive.driveFiles();
    list.textContent = files.length
      ? ""
      : "No projects in My Drive / Gridstow yet.";
    for (const file of files)
      row(list, file.name, date(file.modifiedTime), {
        Open: async () => {
          if (+file.size > limit) throw Error("Project exceeds 20 MB.");
          const data = await drive.download(file);
          await copy(readProject(data, colors), drive.reference(file));
        },
      });
    status("");
  }
  $("projects").onclick = () => {
    changed();
    $("currentProject").hidden = !active;
    $("uploadProject").hidden = !active;
    $("projectName").value = active?.project.name ?? "";
    dialog.showModal();
    run(async () => {
      await local();
      status("");
    });
  };
  $("closeProjects").onclick = () => dialog.close();
  function named() {
    const name = $("projectName").value.trim();
    if (!name) throw Error("Enter a project name.");
    return structuredClone(snapshot(name));
  }
  async function save(project) {
    active.project = project;
    active.modified = Date.now();
    last = JSON.stringify(project);
    await persist(active);
    await local();
    status("Saved in this browser.");
  }
  $("saveProject").onclick = () => run(() => save(named()));
  $("newProject").onclick = () =>
    run(async () => {
      if (active.modified) await active.write;
      const type = active.project.type;
      sessions.delete(type);
      active = null;
      restore({ type });
      dialog.close();
    });
  $("downloadProject").onclick = () =>
    run(() => {
      const project = named();
      const a = document.createElement("a");
      a.download = project.name + ".gridstow";
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(project)], { type: "application/json" }),
      );
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      status("Downloaded an editable copy.");
    });
  $("importProject").onclick = () => $("projectFile").click();
  $("projectFile").onchange = (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (file)
      run(async () => {
        if (file.size > limit) throw Error("Project exceeds 20 MB.");
        await copy(readProject(JSON.parse(await file.text()), colors));
      });
  };
  $("driveSection").hidden = !drive.configured;
  $("connectDrive").onclick = () =>
    run(async () => {
      await drive.connect();
      await remote();
    });
  $("refreshDrive").onclick = () => run(remote);
  $("disconnectDrive").onclick = () => {
    drive.disconnect();
    $("driveFiles").replaceChildren();
    $("drivePanel").hidden = true;
    $("connectDrive").hidden = false;
    status("Disconnected for this session.");
  };
  $("uploadProject").onclick = () =>
    run(async () => {
      const project = named();
      const record = active;
      await save(project);
      status("Saving to Drive…");
      record.link = await drive.upload(project, record.link);
      await persist(record);
      await remote();
      status("Saved to My Drive / Gridstow.");
    });
  return {
    begin,
    changed,
    leave() {
      changed();
      active = null;
    },
  };
}
