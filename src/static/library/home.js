// Library parts: coins and the junk drawer, medicine and the bathroom.
import { bins, board, frontCutout, scooped, small } from "./holders.js";

const medium = [
  [2, 2],
  [2, 1],
  [2, 3],
  [3, 2],
];
const long = [
  [2, 5],
  [1, 5],
  [2, 4],
];
// Diameters: usmint.gov, "Coin specifications", and the European Central Bank's
// "Euro coins, common sides".
const coins = {
  "US coin tray": [
    ["Penny", 19.05],
    ["Nickel", 21.21],
    ["Dime", 17.91],
    ["Quarter", 24.26],
  ],
  "Euro coin tray": [
    ["1c", 16.25],
    ["2c", 18.75],
    ["5c", 21.25],
    ["10c", 19.75],
    ["20c", 22.25],
    ["50c", 24.25],
    ["1 EUR", 23.25],
    ["2 EUR", 25.75],
  ],
};
const coinTrays = Object.entries(coins).map(([name, list]) => ({
  name,
  detail: "One stack per coin",
  keywords: ["change", "money", "cash"],
  ...board({
    columns: 3,
    units: 3,
    gap: 0.4,
    pockets: list.map(([label, width]) => ({
      name: label,
      label,
      shape: "circle",
      width,
      recess: "side",
    })),
  }),
}));

export default {
  id: "home",
  name: "Around the home",
  groups: [
    {
      id: "junk-drawer",
      name: "Junk drawer",
      items: [
        ...coinTrays,
        ...bins([
          [
            "Key bin",
            "Keys",
            "Loose keys and key rings",
            "keychain, spare",
            medium,
            scooped,
          ],
          ["Coin bin", "Coins", "Loose change", "money, cash", small, scooped],
          [
            "Tape roll bin",
            "Tape",
            "Rolls up to 80 mm across",
            "sellotape, masking, electrical, duct",
            [
              [2, 2],
              [2, 3],
              [3, 3],
            ],
            { units: 6 },
          ],
          [
            "Scissors bin",
            "Scissors",
            "Up to 205 mm in 5 cells",
            "shears",
            long,
            frontCutout,
          ],
          [
            "Flashlight bin",
            "Flashlight",
            "Up to 160 mm in 4 cells",
            "torch, headlamp",
            [
              [1, 4],
              [2, 4],
              [1, 3],
            ],
            frontCutout,
          ],
          [
            "Loose battery bin",
            "Batteries",
            "Mixed or used batteries",
            "spare, recycling",
            medium,
          ],
          [
            "Glue bin",
            "Glue",
            "Tubes and bottles",
            "adhesive, superglue",
            [
              [2, 3],
              [1, 3],
              [2, 4],
            ],
          ],
          [
            "Fuse and bulb bin",
            "Fuses",
            "Fuses and small bulbs",
            "lamp, spare",
            small,
            scooped,
          ],
          [
            "Remote bin",
            "Remotes",
            "Up to 205 mm in 5 cells",
            "TV, control",
            long,
            frontCutout,
          ],
          [
            "Odds and ends bin",
            "Misc",
            "Everything else",
            "stuff, various, junk",
            medium,
          ],
        ]),
      ],
    },
    {
      id: "medicine",
      name: "Medicine cabinet",
      items: bins([
        [
          "Pill bottle bin",
          "Pills",
          "Bottles standing or lying",
          "medication, vitamins, tablets",
          [
            [2, 2],
            [2, 3],
            [3, 3],
          ],
          { units: 6 },
        ],
        [
          "Blister pack bin",
          "Medicine",
          "Packs standing up",
          "tablets, medication, pills",
          [
            [3, 2],
            [3, 1],
            [3, 3],
          ],
          { units: 6 },
        ],
        [
          "Bandage bin",
          "Bandages",
          "Strips up to 80 mm",
          "band-aid, plaster, first aid",
          [
            [2, 1],
            [2, 2],
            [1, 2],
          ],
        ],
        [
          "Gauze and tape bin",
          "First aid",
          "Rolls and pads up to 80 mm",
          "bandage, medical",
          [
            [2, 2],
            [2, 3],
            [3, 3],
          ],
          { units: 6 },
        ],
        [
          "Thermometer bin",
          "Thermometer",
          "Up to 160 mm in 4 cells",
          "fever",
          [
            [1, 4],
            [1, 5],
          ],
          frontCutout,
        ],
        [
          "Ointment bin",
          "Ointment",
          "Tubes up to 160 mm in 4 cells",
          "cream, gel",
          [
            [2, 4],
            [1, 4],
            [2, 3],
          ],
        ],
        [
          "Eye drop bin",
          "Eye drops",
          "Small bottles",
          "contact lens, solution",
          small,
        ],
      ]),
    },
    {
      id: "bathroom",
      name: "Bathroom",
      items: bins([
        [
          "Toothbrush bin",
          "Brushes",
          "Up to 205 mm in 5 cells",
          "dental, teeth",
          long,
          frontCutout,
        ],
        [
          "Toothpaste bin",
          "Toothpaste",
          "Tubes up to 205 mm in 5 cells",
          "dental, teeth",
          long,
          frontCutout,
        ],
        [
          "Razor bin",
          "Razors",
          "Up to 160 mm in 4 cells",
          "shaving, blades",
          [
            [2, 4],
            [1, 4],
          ],
          frontCutout,
        ],
        [
          "Cotton swab bin",
          "Swabs",
          "Up to 80 mm in 2 cells",
          "q-tip, buds",
          [
            [2, 1],
            [1, 2],
            [2, 2],
          ],
        ],
        [
          "Cotton pad bin",
          "Pads",
          "Up to 80 mm across",
          "makeup remover, rounds",
          [
            [2, 2],
            [2, 3],
          ],
          { units: 6 },
        ],
        [
          "Lipstick bin",
          "Lipstick",
          "Up to 80 mm in 2 cells",
          "makeup, lip balm, cosmetics",
          [
            [2, 2],
            [1, 2],
            [2, 1],
          ],
        ],
        [
          "Makeup brush bin",
          "Brushes",
          "Up to 205 mm in 5 cells",
          "cosmetics",
          long,
          frontCutout,
        ],
        [
          "Makeup bin",
          "Makeup",
          "Compacts and bottles",
          "cosmetics, powder, mascara",
          [
            [3, 3],
            [2, 3],
            [2, 4],
          ],
          { units: 6 },
        ],
        [
          "Hair tie bin",
          "Hair ties",
          "Bands and scrunchies",
          "elastic, scrunchie",
          medium,
          scooped,
        ],
        [
          "Hair clip bin",
          "Hair clips",
          "Clips and bobby pins",
          "barrette, grips, pins",
          medium,
          scooped,
        ],
        [
          "Comb bin",
          "Combs",
          "Up to 205 mm in 5 cells",
          "hairbrush, brush",
          [
            [2, 5],
            [1, 5],
            [3, 5],
          ],
          frontCutout,
        ],
        [
          "Nail care bin",
          "Nails",
          "Clippers, files and polish",
          "manicure, clipper, varnish",
          [
            [2, 4],
            [2, 2],
            [2, 3],
          ],
        ],
        ["Dental floss bin", "Floss", "Boxes and picks", "teeth", medium],
      ]),
    },
  ],
};
