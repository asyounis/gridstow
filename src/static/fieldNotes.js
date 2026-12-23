// Number fields put a wrong value right when you leave them. Say so in words
// under the field, for people who missed the change or can't see it.
import { fieldName, fieldProblem } from "./access.js";

// These check their own values and explain them in their own message.
const ownMessages = "#setup, #gridSize, .pair:has(#fillWidth)";
const area = (el) => el.closest("aside, details, dialog");
let note,
  problem = "";

const clear = () => note?.remove();

function place(input, text) {
  clear();
  note = document.createElement("p");
  note.className = "fieldNote";
  note.setAttribute("role", "status");
  (
    input.closest("ul") ??
    input.closest(".pair") ??
    input.closest(".line, .step, label") ??
    input
  ).after(note);
  // A status has to be on the page before its text is, to be read out.
  requestAnimationFrame(() => (note.textContent = text));
}

export function explainCorrections() {
  const applies = ({ type, matches }, input) =>
    type === "number" &&
    !matches.call(input, ownMessages + " *, " + ownMessages);
  const check = (input) => {
    problem = input.validity.valid ? "" : fieldProblem(fieldName(input), input);
    if (problem) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
  };
  // Capture both events, to see what was typed before the field corrects it.
  document.addEventListener(
    "input",
    ({ target }) => {
      clear();
      if (applies(target, target)) check(target);
    },
    true,
  );
  document.addEventListener(
    "blur",
    ({ target }) => {
      if (!(target instanceof Element) || !applies(target, target)) return;
      check(target);
      const text = problem;
      problem = "";
      if (!text) return;
      setTimeout(() => {
        if (!target.checkVisibility() || !target.validity.valid) return;
        target.removeAttribute("aria-invalid");
        place(target, text + (target.value && " Using " + target.value + "."));
      });
    },
    true,
  );
  // The note belongs to one part. Drop it when something else is opened.
  document.addEventListener("click", ({ target }) => {
    if (note?.isConnected && !area(note)?.contains(target)) clear();
  });
}
