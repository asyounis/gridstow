// Library parts: cutlery, utensils, coffee, spices and clips.
import { bins, box, frontCutout, grid, scooped, small } from "./holders.js";

const long = { units: 6, heights: [4, 6], ...frontCutout };
const medium = [
  [2, 2],
  [2, 1],
  [2, 3],
  [3, 2],
];
// Cutlery varies by brand. Six cells are 249 mm inside, about the longest that
// still prints in one piece on a 256 mm bed.
const cutlery = [
  [2, 6],
  [1, 6],
  [2, 5],
];
const wide = [
  [3, 6],
  [2, 6],
  [4, 6],
];
const divided = (name, label, detail, words, layouts, options) => ({
  name,
  detail,
  keywords: ["divided", "organizer", "tray", ...words],
  ...box({
    cells: Object.keys(layouts)[0].split(",").map(Number),
    sizes: Object.keys(layouts).map((key) => key.split(",").map(Number)),
    units: 6,
    heights: [4, 6],
    label,
    compartments: layouts,
    ...options,
  }),
});

// 37 × 28 mm Original and 51.5 × 44 mm K-Cup: saneu.com/coffee-pod-sizes
const pods = [
  ["Nespresso Original pod holder", "Nespresso", 37, 28, [3, 4], 2],
  ["K-Cup pod holder", "K-Cup", 51.5, 44, [4, 3], 3],
].map(([name, label, width, tall, cells, units]) => ({
  name,
  detail: `${width} × ${tall} mm each`,
  keywords: ["coffee", "capsule", "Keurig", "espresso"],
  ...grid({
    name: label,
    label,
    shape: "circle",
    width,
    gap: 0.4,
    cells,
    units,
  }),
}));

export default {
  id: "kitchen",
  name: "Kitchen",
  groups: [
    {
      id: "cutlery",
      name: "Cutlery",
      items: [
        divided(
          "Cutlery organizer",
          "Forks|Knives|Spoons|Teaspoons",
          "Up to 245 mm in 6 cells",
          ["silverware", "flatware", "utensils"],
          { "6,6": [4, 1], "5,6": [4, 1], "5,5": [4, 1] },
          frontCutout,
        ),
        ...bins(
          [
            [
              "Fork bin",
              "Forks",
              "Up to 245 mm in 6 cells",
              "dinner, salad",
              cutlery,
            ],
            [
              "Knife bin",
              "Knives",
              "Table knives, up to 245 mm in 6 cells",
              "butter, steak",
              cutlery,
            ],
            [
              "Spoon bin",
              "Spoons",
              "Up to 245 mm in 6 cells",
              "soup, table",
              cutlery,
            ],
            [
              "Teaspoon bin",
              "Teaspoons",
              "Up to 205 mm in 5 cells",
              "small, dessert, coffee",
              [
                [2, 5],
                [1, 5],
                [2, 4],
              ],
            ],
            [
              "Chopstick bin",
              "Chopsticks",
              "Up to 245 mm long",
              "sticks",
              [
                [1, 6],
                [2, 6],
              ],
            ],
            [
              "Reusable straw bin",
              "Straws",
              "Up to 245 mm long",
              "metal, silicone, drinking",
              [
                [1, 6],
                [2, 6],
              ],
            ],
          ],
          long,
        ),
      ],
    },
    {
      id: "utensils",
      name: "Utensils",
      items: [
        ...bins(
          [
            [
              "Spatula bin",
              "Spatulas",
              "Up to 245 mm long",
              "turner, cooking",
              wide,
            ],
            [
              "Whisk bin",
              "Whisks",
              "Up to 245 mm long",
              "beater, baking",
              wide,
            ],
            [
              "Tongs bin",
              "Tongs",
              "Up to 245 mm long",
              "serving, cooking",
              wide,
            ],
            [
              "Cooking utensil bin",
              "Utensils",
              "Up to 245 mm long",
              "ladle, serving spoon, peeler",
              wide,
            ],
            [
              "Peeler and opener bin",
              "Openers",
              "Up to 205 mm long",
              "can opener, bottle opener, corkscrew",
              [
                [2, 5],
                [2, 4],
                [3, 5],
              ],
            ],
          ],
          long,
        ),
        {
          name: "Diagonal utensil organizer",
          detail: "Long utensils lie across the corners",
          keywords: ["spatula", "ladle", "tongs", "whisk", "diagonal"],
          ...box({
            cells: [6, 6],
            units: 6,
            heights: [4, 6],
            label: "Utensils",
            diagonal: true,
            slots: 4,
            angle: 45,
            lean: "right",
          }),
        },
        ...bins([
          [
            "Measuring spoon bin",
            "Spoons",
            "For a set on a ring",
            "measuring, baking, tsp, tbsp",
            [
              [2, 4],
              [1, 4],
              [2, 3],
            ],
          ],
          [
            "Measuring cup bin",
            "Cups",
            "For a nested set",
            "measuring, baking",
            [
              [3, 5],
              [3, 4],
              [4, 5],
            ],
            { units: 6 },
          ],
        ]),
      ],
    },
    {
      id: "coffee-tea",
      name: "Coffee and tea",
      items: [
        ...pods,
        ...bins([
          [
            "Coffee pod bin",
            "Coffee",
            "Loose pods of any system",
            "Vertuo, Dolce Gusto, ESE, capsule, Tassimo",
            [
              [3, 3],
              [2, 3],
              [4, 4],
            ],
            { units: 6 },
          ],
          [
            "Tea bag bin",
            "Tea",
            "81 mm wide or more inside",
            "teabags, sachet",
            [
              [2, 2],
              [2, 3],
              [3, 2],
            ],
            { units: 6 },
          ],
          [
            "Sugar packet bin",
            "Sugar",
            "Packets and sticks",
            "sweetener, stevia, salt, pepper",
            medium,
          ],
        ]),
        divided(
          "Tea organizer",
          "Black|Green|Herbal",
          "81 mm wide compartments",
          ["tea bags", "teabags"],
          { "6,2": [3, 1], "6,3": [3, 1] },
        ),
      ],
    },
    {
      id: "spices",
      name: "Spices",
      items: [
        {
          // specialtybottle.com, 4 oz square spice jar: 1.7 × 4.2 in
          name: "Square spice jar holder",
          detail: "4 oz jars, 43 mm square",
          keywords: ["seasoning", "herb", "bottle"],
          ...grid({
            name: "Spice jar",
            label: "Spices",
            shape: "rectangle",
            width: 43.2,
            gap: 0.8,
            cells: [4, 4],
            units: 4,
          }),
        },
        ...bins([
          [
            "Spice jar bin",
            "Spices",
            "Jars of any shape, standing",
            "seasoning, herb, bottle",
            [
              [2, 4],
              [2, 3],
              [3, 3],
              [2, 6],
            ],
            { units: 6 },
          ],
          [
            "Spice packet bin",
            "Spices",
            "Packets standing up",
            "seasoning, sachet, envelope",
            [
              [3, 2],
              [3, 3],
              [2, 2],
            ],
            { units: 6 },
          ],
        ]),
      ],
    },
    {
      id: "small-kitchen",
      name: "Clips and small things",
      items: bins([
        [
          "Bag clip bin",
          "Bag clips",
          "Clips and pegs",
          "chip clip, sealing",
          medium,
        ],
        [
          "Twist tie bin",
          "Twist ties",
          "Up to 120 mm in 3 cells",
          "wire, bread",
          [
            [1, 3],
            [1, 2],
            [2, 2],
          ],
        ],
        [
          "Kitchen rubber band bin",
          "Bands",
          "Any size",
          "elastic",
          small,
          scooped,
        ],
        [
          "Birthday candle bin",
          "Candles",
          "Up to 120 mm in 3 cells",
          "cake, party",
          [
            [1, 3],
            [2, 3],
            [1, 2],
          ],
        ],
        [
          "Match bin",
          "Matches",
          "Boxes or loose matches",
          "matchbox, fire",
          [
            [2, 1],
            [2, 2],
            [1, 1],
          ],
        ],
        [
          "Lighter bin",
          "Lighters",
          "Pocket lighters",
          "fire, gas, bic",
          [
            [1, 2],
            [2, 2],
            [2, 1],
          ],
        ],
        [
          "Long lighter bin",
          "Lighters",
          "Up to 245 mm long",
          "candle, grill, stove",
          [
            [1, 6],
            [2, 6],
          ],
          frontCutout,
        ],
        [
          "Toothpick bin",
          "Toothpicks",
          "Picks and skewers up to 80 mm",
          "cocktail, party",
          [
            [1, 2],
            [2, 2],
          ],
        ],
        [
          "Cookie cutter bin",
          "Cutters",
          "Any shape",
          "biscuit, baking",
          [
            [3, 3],
            [2, 2],
            [4, 3],
          ],
          { units: 6 },
        ],
      ]),
    },
  ],
};
