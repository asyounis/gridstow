// Swap a name for a text field. Enter or leaving the field saves the new name,
// Escape or an empty name keeps the old one.
let finish;
export function finishRename() {
  finish?.();
}
export function rename(target, label, name, commit) {
  finishRename();
  const input = document.createElement("input");
  input.className = "nameInput";
  input.value = name;
  input.maxLength = 80;
  input.setAttribute("aria-label", label);
  const opener = document.activeElement;
  finish = (keep = true) => {
    finish = null;
    const value = input.value.trim();
    target.hidden = false;
    input.remove();
    if (keep && value && value !== name) commit(value);
  };
  input.onblur = finishRename;
  input.onkeydown = (e) => {
    if (e.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
    e.preventDefault();
    finish(e.key === "Enter");
    opener.focus();
  };
  // Match the name's height so the page doesn't shift under the pointer.
  if (target.localName === "button")
    input.style.height = target.offsetHeight + "px";
  if (target.id === "projectTitle")
    input.style.width = target.offsetWidth + "px";
  target.hidden = true;
  (target.closest(".partButton, .layoutButton") ?? target).after(input);
  input.focus();
  input.select();
}
// Rename a saved project. The entry only changes once the write succeeds.
export async function renameEntry(entry, name, load, write) {
  const project = { ...(await load(entry)).project, name };
  await write(entry, project);
  Object.assign(entry, { name, project });
}
