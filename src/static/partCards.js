// The large cards are the only way to add a part, and their pictures stand in
// for parts that have no thumbnail yet.
export const partCards = {
  Baseplate: "cardPlate",
  Box: "cardBox",
  Riser: "cardRiser",
  Cutout: "cardCutout",
};
export const partIcon = (type) =>
  document.getElementById(partCards[type]).querySelector("img").src;
