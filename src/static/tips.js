// The ? buttons. Each entry explains one setting in a sentence or two, by the
// id of its control or heading. Settings that speak for themselves, such as
// width, have none, because a ? on everything would be clutter.
import { tapOrDrag } from "./touch.js";
import { assumptions } from "./estimate.js";

const magnets = (project) => ({
  on: project
    ? "Adds holes for small round magnets to every part, so that boxes hold on to the baseplate. You can still turn them off on a single part."
    : "Adds four holes per cell for small round magnets. Turn them on for the baseplate and for the parts that sit on it, so that the two hold together.",
  side: "How much wider the hole is than the magnet. Lower it if magnets fall out, or raise it if they don’t go in.",
  extra:
    "How much deeper the hole is than the magnet. A little extra keeps the magnet from sticking out.",
});
const band =
  "Prints the top of the part in another color, measured down from the highest point. Needs a printer that can change filament.";
const lip =
  "A 3.8 mm rim around the top that holds the feet of the part above, so you can stack them.";

export const tips = {
  // Baseplate
  plateSizeTitle:
    "Grid cells counts whole Gridfinity squares. Dimensions fits as many as it can into the size of your drawer.",
  plateHalves:
    "Fills a leftover strip at the right or front with half-size cells. Only boxes with half-cell sizes fit in them.",
  alignTitle:
    "A drawer rarely fits a whole number of cells. This decides on which side the leftover space goes.",
  "plateWalls-on":
    "Puts walls around the baseplate, so you can lift out the whole tray with its boxes. You can add handles on two sides.",
  "plateWalls-height":
    "Measured like the height of a box. A 42 mm wall is level with a 6 U box.",

  // Box
  boxHeightTitle:
    "Gridfinity counts height in units (U) of 7 mm, so a 6 U box is 42 mm high. You can also enter it in millimeters or inches.",
  compartmentsTitle:
    "Dividers split the box into equal parts. Diagonal ones run at an angle, so long tools fit in a shorter box.",
  stackable: lip,
  labelToggle:
    "A small ledge inside the back wall. Leave it blank for a sticker, or print text and a picture on it.",
  scoop:
    "Curves the floor up to the front wall, so you can slide small parts out with a finger.",
  notchTitle:
    "Openings in the wall that let you reach in and lift things out. Pick one or more walls.",
  lidToggle:
    "Adds a lid as a second piece to print. The preview shows it raised above the box.",
  lidGap:
    "The play between the lid and the box. Raise it if the lid is tight, or lower it if it rattles.",
  thicknessTitle:
    "Thicker walls and floors are stiffer but use more filament. The standard is 1.2 mm.",
  halfCells:
    "Lets you pick sizes such as 1.5 × 1. The box gets smaller feet, so it can also sit halfway between two cells.",
  bandEnabled: band,

  // Riser
  "riser-bodyMM": "How far the riser lifts the bin on top of it. 1 U is 7 mm.",
  "riser-binMM":
    "The height of the short bin you will put on the riser. The note below says which taller bin the two will match.",

  // Cutout
  "cut-gap":
    "Extra space on every side of the object. Raise it if your tool is hard to take out.",
  finger:
    "Round openings beside the object that make room for your fingers. Automatic adds one on each side.",
  arrangeTitle:
    "Auto arrange packs everything into the smallest tray it can find. Fit tray only trims the space around your own arrangement.",
  outputTitle:
    "A solid block has feet and sits on the baseplate. A removable insert has no feet and drops into a box.",
  "cut-wall":
    "The wall thickness of the box that the insert goes in, so that the insert comes out the right size.",
  "cut-fit": "The space left between the insert and each wall of the box.",
  cutAuto:
    "Makes the tray just high enough for the deepest pocket. Turn it off to enter a height yourself.",
  cutLip: lip,
  "cut-floor": "The least material to leave under the deepest pocket.",
  "cut-spacing":
    "The least material to leave between two pockets. Pockets that are closer turn red. Pockets that overlap join into one.",
  cutTogether:
    "These shapes overlap and make one pocket. Turn this on to move and turn the whole pocket. Turn it off to adjust one shape.",
  cutBandEnabled: band,

  // Magnets, in every editor and the project settings
  ...Object.fromEntries(
    ["plate", "box", "riser", "cut", "project"].flatMap((part) =>
      Object.entries(magnets(part === "project")).map(([key, text]) => [
        `${part}Magnets-${key}`,
        text,
      ]),
    ),
  ),

  // Project settings
  sharedHeight:
    "Gives every box and cutout the same height, so their tops line up. You can still change it on a single part.",
  gridSize:
    "The width of one grid square. Keep 42 mm to fit standard Gridfinity parts.",

  // Layout
  printedTitle:
    tapOrDrag + " Drop it on a part with a stacking lip to stack it.",
  checkTitle:
    "Shows parts that can’t sit where they are, and parts that fit but could slide.",
  layoutFilamentName: assumptions,

  // Print setup
  margin:
    "Keeps parts away from the edge of the print bed. Leave room here if you print with a brim.",
  rotate:
    "Turns the part a quarter turn when it fits the print bed better that way.",
  strategy:
    "Large baseplates are cut into pieces that fit your printer. Balanced makes them about the same size, and the others leave the smaller pieces on one side.",
  tabs: "Adds dovetails that lock the pieces of a split baseplate together without glue.",
  clearance:
    "The space between the two halves of a connector. Raise it if the pieces don’t go together.",
  fitSheet:
    "Prints only the outlines of your pockets as a thin sheet, to check the fit with little filament.",
  filamentName: assumptions,
};

const $ = (id) => document.getElementById(id);
const create = (name, className, text) =>
  Object.assign(document.createElement(name), { className, textContent: text });
// Close to the ?, above it if there is room, and never off the screen.
export function tipPlace(button, tip, [width, height]) {
  const margin = 8;
  const left = button.left + button.width / 2 - tip.width / 2;
  const above = button.top - tip.height - 4;
  return {
    left: Math.max(margin, Math.min(left, width - tip.width - margin)),
    top:
      above >= margin
        ? above
        : Math.min(button.bottom + 4, height - tip.height - margin),
  };
}

// Only one tip is open at a time. A click keeps it open until the next click.
let open, timer;
function place() {
  if (!open) return;
  const { left, top } = tipPlace(
    open.button.getBoundingClientRect(),
    open.tip.getBoundingClientRect(),
    [document.documentElement.clientWidth, innerHeight],
  );
  open.tip.style.left = left + "px";
  open.tip.style.top = top + "px";
}
function hide() {
  clearTimeout(timer);
  if (open?.tip.matches(":popover-open")) open.tip.hidePopover();
  open = null;
}
function show(button, tip, pinned) {
  clearTimeout(timer);
  if (open?.tip !== tip) {
    hide();
    open = { button, tip };
    tip.showPopover();
    place();
  }
  open.pinned = pinned;
}
// Wait a moment, so that the pointer can move from the ? onto the text.
function leave() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (!open || open.pinned || open.button.matches(":focus-visible")) return;
    hide();
  }, 200);
}

function addTip(id, text) {
  const target = $(id);
  const label = target.labels?.[0];
  const button = create("button", "help", "?");
  const tip = create("span", "tip", text);
  button.type = "button";
  tip.id = id + "-tip";
  tip.popover = "manual";
  tip.setAttribute("role", "tooltip");
  button.setAttribute("aria-describedby", tip.id);
  const title = label ?? target;
  // The title without a readout beside it or a control inside it.
  const name = [...title.childNodes]
    .filter((node) => !node.matches?.("small, input, select"))
    .map((node) => node.textContent)
    .join("")
    .trim();
  button.setAttribute("aria-label", "Help: " + name);

  if (target.matches("span")) target.after(button, tip);
  else if (!label) title.firstChild.after(button, tip);
  else {
    // Beside the label and not inside it, or the setting's name would include
    // the help. A label around its control becomes a row with both.
    const row = create("span", "tipRow", "");
    if (label.contains(target)) {
      const field = create("div", label.className || "field", "");
      if (label.id) field.id = label.id;
      field.hidden = label.hidden;
      label.removeAttribute("id");
      label.removeAttribute("class");
      label.hidden = false;
      label.htmlFor = id;
      label.replaceWith(field);
      field.append(row, target);
    } else label.replaceWith(row);
    row.append(label, button, tip);
  }

  for (const el of [button, tip]) {
    el.onpointerenter = (e) => {
      if (e.pointerType === "touch") return;
      clearTimeout(timer);
      if (open?.tip !== tip)
        timer = setTimeout(() => show(button, tip, false), 120);
    };
    el.onpointerleave = leave;
  }
  button.onfocus = () => {
    if (button.matches(":focus-visible")) show(button, tip, false);
  };
  button.onblur = () => {
    if (open?.tip === tip && !tip.matches(":hover")) hide();
  };
  button.onclick = () => {
    if (open?.tip === tip && open.pinned) hide();
    else show(button, tip, true);
  };
}

// Call this once every editor has made its controls.
export function addTips() {
  for (const [id, text] of Object.entries(tips)) addTip(id, text);
  addEventListener("pointerdown", (e) => {
    if (open && !e.target.closest?.(".help, .tip")) hide();
  });
  // Escape closes the tip and leaves the popup or selection behind it alone.
  addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape" || !open) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      hide();
    },
    true,
  );
  addEventListener("scroll", place, true);
  addEventListener("resize", place);
}
