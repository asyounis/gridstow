// Small helpers for building page elements and the words in them.

// The text is set as plain text, so a name can never add markup to the page.
export function element(tag, text, className) {
  const el = document.createElement(tag);
  el.textContent = text ?? "";
  if (className) el.className = className;
  return el;
}
export const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");
