// Small outline drawings that go to the left of a box label, such as a bolt
// from the side and from the top. Each picture is a list of closed paths in
// millimeters, filled even-odd, with y pointing up. Pictures are centered
// vertically on 0 and start at x = 0. Lines are wide enough for a 0.4 mm nozzle.
const line = 0.65;
const round = (d, cx, sides, turn = 0) =>
  Array.from({ length: sides }, (_, i) => {
    const t = (2 * Math.PI * i) / sides + turn;
    return [cx + (d / 2) * Math.cos(t), (d / 2) * Math.sin(t)];
  });
const circle = (d, cx) => round(d, cx, 48);
// Measured across corners, with a corner at the top.
const hexagon = (d, cx) => round(d, cx, 6, Math.PI / 6);
const rectangle = (left, bottom, right, top) => [
  [left, bottom],
  [right, bottom],
  [right, top],
  [left, top],
];
// A shape with left-right symmetry, from its right half listed top to bottom.
const mirrored = (cx, half) => [
  ...half.map(([x, y]) => [cx + x, y]),
  ...half.map(([x, y]) => [cx - x, y]).reverse(),
];

const high = 3.2,
  shank = 1.35;
// Slanted windows down a shank, so that the lines between them read as thread.
const thread = (cx, top, count) =>
  Array.from({ length: count }, (_, i) => {
    const y = top - 1.25 * i,
      x = shank - line;
    return [
      [cx - x, y - 0.3],
      [cx + x, y],
      [cx + x, y - 0.6],
      [cx - x, y - 0.9],
    ];
  });
// `head` is the right half of the head from the top down to the shank, and
// `windows` are the openings inside its outline.
const screw = (wide, head, windows) => {
  const cx = wide / 2,
    under = head.at(-1)[1];
  return [
    mirrored(cx, [...head, [shank, under], [shank, -high]]),
    ...windows.map((half) => mirrored(cx, half)),
    ...thread(cx, under - 0.25, Math.floor((under + high - 0.5) / 1.25)),
  ];
};
const topView = (x, d, recess) => [
  circle(d, x + d / 2),
  circle(d - 2 * line, x + d / 2),
  recess(x + d / 2),
];
const allen = (cx) => hexagon(2.9, cx);
const cross = (cx) => {
  const a = 0.4,
    b = 1.5;
  return [
    [a, b],
    [a, a],
    [b, a],
    [b, -a],
    [a, -a],
    [a, -b],
    [-a, -b],
    [-a, -a],
    [-b, -a],
    [-b, a],
    [-a, a],
    [-a, b],
  ].map(([x, y]) => [cx + x, y]);
};
const slot = (cx) => rectangle(cx - 1.55, -0.4, cx + 1.55, 0.4);

// The right half of a domed head and of the opening in it.
const dome = (r, tall, inset = 0) => [
  ...Array.from({ length: 13 }, (_, i) => {
    const t = (Math.PI / 2) * (i / 12);
    return [
      (r - inset) * Math.sin(t),
      high - tall + inset + (tall - 2 * inset) * Math.cos(t),
    ];
  }).slice(1),
  ...(inset ? [] : [[r, high - tall - 0.3]]),
];
const flat = 5.6; // Across the flats of a hexagon 2 * high tall.
const flats = (left, right) =>
  [
    [2, high - line],
    [-1.35, 1.35],
    [line - high, -2],
  ].map(([bottom, top]) => rectangle(left + line, bottom, right - line, top));
const knurl = (left, right, bottom, top) => {
  const n = 3,
    wide = (right - left - (n + 1) * line) / n;
  return Array.from({ length: n }, (_, i) => {
    const x = left + line + i * (wide + line);
    return rectangle(x, bottom + line, x + wide, top - line);
  });
};

// A straight head with chamfered or square corners.
const block = (r, tall) => [
  [r, high],
  [r, high - tall],
];
const opening = (r, tall) => [
  [r - line, high - line],
  [r - line, high - tall + line],
];
const nutTop = flat / 2;
const sunkHalf = [
  [1.9, high - line],
  [1, 1.55],
];
const sunkOpening = mirrored(2.7, sunkHalf);
const countersunk = screw(
  5.4,
  [
    [2.7, high],
    [2.7, high - 0.6],
    [shank, 0.9],
  ],
  [sunkHalf],
);

// The three sides of an upright hexagonal post, down to `bottom`.
const post = (bottom) =>
  [
    [0.65, 1.2],
    [1.85, 2.95],
    [3.6, 4.15],
  ].map(([left, right]) => rectangle(left, bottom + line, right, high - line));
const postTop = [hexagon(6.4, 5.7 + nutTop), circle(3, 5.7 + nutTop)];

export const pictures = {
  socket: {
    name: "Socket head screw",
    paths: [
      ...screw(5, block(2.5, 2.7), [opening(2.5, 2.7)]),
      ...topView(6, 5.6, allen),
    ],
  },
  button: {
    name: "Button head screw",
    paths: [
      ...screw(5.2, dome(2.6, 2.3), [dome(2.6, 2.3, line)]),
      ...topView(6.2, 5.6, allen),
    ],
  },
  countersunk: {
    name: "Countersunk screw",
    paths: [...countersunk, ...topView(6.4, 5.6, allen)],
  },
  countersunkCross: {
    name: "Countersunk screw, Phillips",
    paths: [...countersunk, ...topView(6.4, 5.6, cross)],
  },
  woodScrew: {
    name: "Wood screw, Phillips",
    paths: [
      // Widens under the head and ends in a point.
      mirrored(2.7, [
        [2.7, high],
        [2.7, high - 0.6],
        [shank, 0.9],
        [shank, -1.4],
        [0.3, -high],
      ]),
      sunkOpening,
      ...thread(2.7, 0.65, 2),
      ...topView(6.4, 5.6, cross),
    ],
  },
  bearing: {
    name: "Bearing",
    paths: [
      rectangle(0, -high, 2.4, high),
      rectangle(line, line - high, 2.4 - line, high - line),
      circle(6.4, 6.6),
      circle(5.1, 6.6),
      circle(3.7, 6.6),
      circle(2.3, 6.6),
    ],
  },
  oRing: {
    name: "O-ring",
    paths: [
      circle(1.3, 0.65).map(([x, y]) => [x, y + 2.35]),
      circle(1.3, 0.65).map(([x, y]) => [x, y - 2.35]),
      circle(6, 5.3),
      circle(3.6, 5.3),
    ],
  },
  spring: {
    name: "Spring",
    paths: [
      // The front half of each turn, between two flat ends.
      rectangle(0, high - 0.7, 4.6, high),
      ...[1.25, 0, -1.25].map((y) => [
        [0, y - 0.75],
        [4.6, y],
        [4.6, y + 0.75],
        [0, y],
      ]),
      rectangle(0, -high, 4.6, 0.7 - high),
      circle(6, 8.7),
      circle(4.6, 8.7),
    ],
  },
  hexBolt: {
    name: "Hex bolt",
    paths: [
      ...screw(5.6, block(2.8, 2.3), []),
      rectangle(line, 0.9 + line, 1.2, high - line),
      rectangle(1.2 + line, 0.9 + line, 4.4 - line, high - line),
      rectangle(4.4, 0.9 + line, 5.6 - line, high - line),
      hexagon(6.4, 6.6 + nutTop),
      hexagon(6.4 - 2.31 * line, 6.6 + nutTop),
    ],
  },
  pan: {
    name: "Pan head screw, Phillips",
    paths: [
      ...screw(5.2, dome(2.6, 2.4), [dome(2.6, 2.4, line)]),
      ...topView(6.2, 5.6, cross),
    ],
  },
  slotted: {
    name: "Cheese head screw, slotted",
    paths: [
      ...screw(5, [[0.4, high - 0.9], [0.4, high], ...block(2.5, 2.7)], []),
      ...topView(6, 5.6, slot),
    ],
  },
  setScrew: {
    name: "Set screw",
    paths: [
      mirrored(1.5, [
        [1.1, high],
        [1.5, high - 0.4],
        [1.5, 0.4 - high],
        [1.1, -high],
      ]),
      ...thread(1.5, 2.55, 4),
      ...topView(4, 5.6, allen),
    ],
  },
  nut: {
    name: "Hex nut",
    paths: [
      rectangle(0, -high, 2.6, high),
      ...flats(0, 2.6),
      hexagon(6.4, 3.6 + nutTop),
      circle(3.2, 3.6 + nutTop),
    ],
  },
  lockNut: {
    name: "Lock nut",
    paths: [
      // The nylon collar stands out to the right of the hexagon.
      [
        [0, -high],
        [2.6, -high],
        [2.6, -2.3],
        [3.7, -1.9],
        [3.7, 1.9],
        [2.6, 2.3],
        [2.6, high],
        [0, high],
      ],
      ...flats(0, 2.6),
      hexagon(6.4, 4.7 + nutTop),
      circle(4.1, 4.7 + nutTop),
      circle(3, 4.7 + nutTop),
      circle(1.7, 4.7 + nutTop),
    ],
  },
  squareNut: {
    name: "Square nut",
    paths: [
      rectangle(0, -2.8, 0.9, 2.8),
      rectangle(1.9, -2.8, 7.5, 2.8),
      circle(3.2, 4.7),
    ],
  },
  washer: {
    name: "Washer",
    paths: [rectangle(0, -3, 0.8, 3), circle(6, 4.8), circle(3.2, 4.8)],
  },
  standoff: {
    name: "Standoff, two threaded holes",
    paths: [rectangle(0, -high, 4.8, high), ...post(-high), ...postTop],
  },
  standoffStud: {
    name: "Standoff with a threaded stud",
    paths: [
      mirrored(2.4, [
        [2.4, high],
        [2.4, 0],
        [shank, 0],
        [shank, -high],
      ]),
      ...post(0),
      ...thread(2.4, -0.25, 2),
      ...postTop,
    ],
  },
  insert: {
    name: "Heat-set insert",
    paths: [
      // Two knurled bands with a groove between them.
      mirrored(2.3, [
        [2.3, high],
        [2.3, 0.4],
        [1.8, 0.4],
        [1.8, -0.4],
        [2.3, -0.4],
        [2.3, -high],
      ]),
      ...knurl(0, 4.6, 0, high),
      ...knurl(0, 4.6, -high, 0),
      Array.from({ length: 48 }, (_, i) => {
        const t = (2 * Math.PI * i) / 48,
          r = i % 4 < 2 ? 3 : 2.45;
        return [8.6 + r * Math.cos(t), r * Math.sin(t)];
      }),
      circle(3, 8.6),
    ],
  },
};
export const pictureWidth = (key) =>
  Math.max(...pictures[key].paths.flat().map(([x]) => x));
