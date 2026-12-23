// What a new box, riser or cutout starts with.
import { pla } from "./colors.js";

// New parts and the parts library both start from these designs.
export const defaultBox = {
  width: 3,
  depth: 2,
  // Half-size feet, for sizes and places in steps of half a cell.
  halfCells: false,
  bodyMM: 42,
  stackable: false,
  bodyColor: pla.Orange,
  textColor: pla.Black,
  bandColor: pla.Brown,
  bandMM: 0,
  label: null,
  picture: null,
  labelMode: "blank",
  wall: 1.2,
  floor: 1.2,
  columns: 1,
  rows: 1,
  // Diagonal dividers replace the columns and rows while they are on.
  diagonal: false,
  slots: 3,
  angle: 45,
  lean: "right",
  scoop: false,
  // Walls with a finger cutout, one per compartment, and its size in mm.
  notchSides: [],
  notchWidth: 25,
  notchDepth: 20,
  magnets: null,
  // Null, or { type, gap } for a box with a lid.
  lid: null,
  // Set for holders with a sloped top. See engine/tilt.js.
  tilt: undefined,
  // Set once a box follows the project settings or gets its own values.
  ownMagnets: undefined,
  ownHeight: undefined,
  freeMM: undefined,
  // Millimeters per cell, when it is not the standard 42.
  pitch: undefined,
};

export const defaultRiser = {
  width: 2,
  depth: 2,
  // How far it lifts, and the height of the short bin that goes on top.
  bodyMM: 21,
  binMM: 21,
  wall: 1.2,
  bodyColor: pla.Orange,
  magnets: null,
  ownMagnets: undefined,
  ownHeight: undefined,
  freeMM: undefined,
  pitch: undefined,
};

export const defaultCutout = () => ({
  items: [],
  labels: [],
  bodyColor: pla.Turquoise,
  textColor: pla.Black,
  bandColor: pla.White,
  bandMM: 0,
  insert: false,
  lip: false,
  wall: 1.2,
  fit: 0.3,
  floor: 2,
  spacing: 2,
  magnets: null,
});
export const pocket = (points, name) => ({
  points,
  name,
  x: 0,
  y: 0,
  depth: 10,
  gap: 0.5,
  angle: 0,
  finger: "off",
  diameter: 20,
  fingerDepth: 8,
  fx: 0,
  fy: 0,
});
