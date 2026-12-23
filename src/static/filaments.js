// Bambu Lab PLA Basic and Matte hex tables, combined by color value
// https://store.bblcdn.com/s7/default/1084369ef84345bbaa5d704a492954e0/Bambu_PLA_Basic_Hex_Code.pdf
// https://bambulab-us.myshopify.com/products/pla-matte?variant=41078280159368
export const pla = {
  White: "#FFFFFF",
  "Light Gray": "#D1D3D5",
  Silver: "#A6A9AA",
  "Ash Gray": "#9B9EA0",
  "Warm Gray": "#8E9089",
  Gray: "#757575",
  "Blue Gray": "#5B6579",
  "Dark Gray": "#545454",
  Black: "#000000",

  Cream: "#F7E6DE",
  "Warm White": "#CBC6B8",
  Beige: "#E8DBB7",
  Tan: "#D3B7A7",
  Caramel: "#AE835B",
  Taupe: "#7D6556",
  Brown: "#9D432C",
  "Cocoa Brown": "#6F5034",
  "Dark Brown": "#4D3324",
  Bronze: "#847D48",
  Gold: "#E4BD68",

  Maroon: "#9D2235",
  "Dark Red": "#BB3D43",
  Red: "#C12E1F",
  Scarlet: "#DE4343",
  Terracotta: "#B15533",
  Orange: "#FF6A13",
  Amber: "#FF9016",
  Peach: "#F99963",
  "Golden Yellow": "#FEC600",
  "Light Yellow": "#F7D959",
  Yellow: "#F4EE2A",

  Lime: "#BECF00",
  "Light Green": "#C2E189",
  Olive: "#68724D",
  "Forest Green": "#3F8E43",
  Green: "#00AE42",
  Mint: "#61C680",
  Turquoise: "#00B1B7",
  "Ice Blue": "#A3D8E1",
  "Sky Blue": "#56B7E6",
  Cyan: "#0086D6",
  "Ocean Blue": "#0078BF",
  "Cobalt Blue": "#0056B8",
  Blue: "#0A2989",
  Navy: "#042F56",

  Indigo: "#482960",
  Purple: "#5E43B7",
  Lilac: "#AE96D4",
  Plum: "#950051",
  Magenta: "#EC008C",
  "Hot Pink": "#F5547C",
  Pink: "#F55A74",
  "Light Pink": "#E8AFCF",
};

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
