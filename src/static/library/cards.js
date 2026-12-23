// Library parts: trays and holders for SD and microSD cards.
import { board, grid } from "./holders.js";

// Wikipedia, "Comparison of memory cards": SD 24 × 32 × 2.1 mm,
// microSD 11 × 15 × 1.0 mm. Upright cards stand on their short edge.
const SD = {
  name: "SD card",
  label: "SD",
  shape: "rectangle",
  width: 24,
  length: 2.1,
};
const microSD = {
  name: "microSD card",
  label: "microSD",
  shape: "rectangle",
  width: 11,
  length: 1,
};
const sdDetail = "24 × 32 × 2.1 mm each";
const microDetail = "11 × 15 × 1 mm each";
const sdWords = ["SDHC", "SDXC", "camera", "memory"];
const microWords = ["TF", "micro SD", "SDHC", "SDXC", "phone", "memory"];

// The walls leave room to pinch a card.
const upright = (name, detail, keywords, options) => ({
  name,
  detail,
  keywords,
  ...grid({ gap: 0.3, wall: 4.5, ...options }),
});
const repeat = (n, pocket) => Array.from({ length: n }, () => ({ ...pocket }));

export default {
  id: "cards",
  name: "Memory cards",
  groups: [
    {
      id: "sd",
      name: "SD cards",
      items: [
        upright("SD card holder, small", sdDetail, sdWords, {
          ...SD,
          units: 3,
          cells: [2, 1],
        }),
        upright("SD card holder, large", sdDetail, sdWords, {
          ...SD,
          units: 3,
          cells: [3, 2],
        }),
        {
          name: "SD card tray, lying flat",
          detail: sdDetail + ", labels visible",
          keywords: [...sdWords, "finger recess"],
          ...board({
            columns: 3,
            units: 2,
            depth: 2.1,
            pockets: repeat(6, {
              name: "SD card",
              label: "SD",
              shape: "rectangle",
              width: 24,
              length: 32,
              recess: "side",
            }),
          }),
        },
        {
          name: "SD and microSD card holder",
          detail: "SD on the left, microSD on the right",
          keywords: ["mixed", "combo", ...sdWords, ...microWords],
          ...grid({
            cells: [3, 2],
            units: 3,
            gap: 0.3,
            wall: 4.5,
            sections: [
              { ...SD, share: 0.6 },
              { ...microSD, depth: 7.25, share: 0.4 },
            ],
          }),
        },
      ],
    },
    {
      id: "microsd",
      name: "microSD cards",
      items: [
        upright("microSD card holder, small", microDetail, microWords, {
          ...microSD,
          units: 2,
          cells: [1, 1],
        }),
        upright("microSD card holder, large", microDetail, microWords, {
          ...microSD,
          units: 2,
          cells: [2, 1],
        }),
      ],
    },
  ],
};
