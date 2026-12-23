// The window for choosing a filament color, shared by all color buttons.
import { pla } from "./colors.js";
export { pla };

const dialog = document.getElementById("filamentPalette");
const grid = document.getElementById("filamentGrid");
const choices = new Map();
let choose;
function swatch(button, name, hex) {
  const chip = document.createElement("span");
  chip.className = "filamentChip";
  chip.style.backgroundColor = hex;
  button.replaceChildren(chip, document.createTextNode(name));
  button.title = name + " · " + hex;
  button.value = hex;
}
for (const [name, hex] of Object.entries(pla)) {
  const button = document.createElement("button");
  swatch(button, name, hex);
  button.onclick = () => {
    dialog.close();
    choose(hex);
  };
  grid.append(button);
  choices.set(hex, button);
}
document.getElementById("closePalette").onclick = () => dialog.close();

// Make a button open the window. Returns a function that shows a color on the
// button without choosing it.
export function filamentPicker(button, onSelect) {
  const role = button.dataset.filament;
  button.setAttribute("aria-haspopup", "dialog");
  function sync(hex) {
    if (button.value === hex) return;
    const name = choices.get(hex).textContent;
    swatch(button, name, hex);
    button.setAttribute("aria-label", role + " · " + name);
  }
  button.onclick = () => {
    document.getElementById("paletteRole").textContent = role;
    for (const [hex, option] of choices)
      option.setAttribute("aria-pressed", hex === button.value);
    choose = (hex) => {
      sync(hex);
      onSelect(hex);
    };
    dialog.showModal();
    choices.get(button.value).focus();
  };
  return sync;
}
