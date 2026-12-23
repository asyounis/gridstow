// Millimeters per cell. Standard Gridfinity parts use 42. Smaller cells leave
// no room for four magnets, and larger ones outgrow print beds quickly.
export const standard = 42;
export const smallest = 30;
export const largest = 60;

// Heights every Gridfinity part shares: the feet that drop into a baseplate, and
// the rim around the top that holds the feet of the part above.
export const feetHeight = 4.75;
export const lipHeight = 3.8;

// Cells in a length, allowing for rounding in saved sizes. Baseplates with half
// cells can end in one.
export const cellsIn = (mm, pitch, halfCells = false) =>
  halfCells
    ? Math.floor((2 * mm) / pitch + 1e-6) / 2
    : Math.floor(mm / pitch + 1e-6);

// A baseplate has up to 12 cells per side, plus leftover space of less than
// one more cell. Anything longer is cut to 12 whole cells.
export const longest = (pitch) => +(13 * pitch - 0.001).toFixed(3);
export const fitPlate = (mm, pitch) =>
  mm > longest(pitch) ? 12 * pitch : Math.max(pitch, mm);

// The most parts in one layout.
export const maxItems = 500;
