// Millimeters per cell. Standard Gridfinity parts use 42. Smaller cells leave
// no room for four magnets, and larger ones outgrow print beds quickly.
export const standard = 42;
export const smallest = 30;
export const largest = 60;

// Whole cells in a length, allowing for rounding in saved sizes.
export const cellsIn = (mm, pitch) => Math.floor(mm / pitch + 1e-6);
