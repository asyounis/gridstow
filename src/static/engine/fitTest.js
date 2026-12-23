// Checks the choices of the fit test, a small print for finding the right
// clearances, and works out its sizes.
import { hole } from "../shapes.js";
import { pictures } from "./labelPictures.js";
import { measures, widest } from "./magnets.js";
import { num, pitchOf } from "./plan.js";

// Millimeters added to a magnet's diameter, and to each side of a pocket.
// These are the numbers the editors ask for.
const magnetSteps = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7];
const pocketSteps = [0.1, 0.2, 0.3, 0.4, 0.5];
export const pocketRange = [4, 20];

// Check the choices and turn them into sizes for the test pieces.
export function fitTestSpec({ magnets, pocket, label, ...grid }) {
  const spec = { magnets: null, pocket: null, label: null };
  if (magnets) {
    const { diameter, thickness, extra } = measures(magnets);
    spec.magnets = {
      depth: +(thickness + extra).toFixed(3),
      holes: magnetSteps
        .map((side) => [side, +(diameter + side).toFixed(3)])
        .filter(([, across]) => across <= widest),
    };
  }
  if (pocket) {
    if (!["circle", "hexagon"].includes(pocket.shape))
      throw Error("Choose a round or hexagonal pocket.");
    spec.pocket = {
      points: hole(pocket.shape, num(pocket.size, ...pocketRange)),
      steps: pocketSteps,
    };
  }
  if (label) {
    const text = label.text.trim(),
      picture = label.picture || null;
    if (text.length > 40 || /\p{C}/u.test(text))
      throw Error("Use up to 40 printable characters.");
    if (picture && !Object.hasOwn(pictures, picture))
      throw Error("Choose a picture from the list.");
    if (!text && !picture) throw Error("Enter a label or choose a picture.");
    spec.label = { text, picture, w: pitchOf(grid) - 0.5 };
  }
  if (!spec.magnets && !spec.pocket && !spec.label)
    throw Error("Choose at least one thing to test.");
  return spec;
}
