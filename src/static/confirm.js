// Ask before an action in the app's own popup. Resolves to true only when the
// action button is clicked. Cancel, Escape and leaving the page mean no.
export function confirmAction({ title, message, action }) {
  const $ = (id) => document.getElementById(id);
  const dialog = $("confirm");
  $("confirmTitle").textContent = title;
  $("confirmMessage").textContent = message;
  $("confirmAction").textContent = action;
  // Escape keeps the previous answer unless it is cleared.
  dialog.returnValue = "";
  return new Promise((resolve) => {
    dialog.onclose = () => resolve(dialog.returnValue === "yes");
    dialog.showModal();
  });
}
