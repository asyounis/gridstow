// Library parts: boards, cables, components and soldering.
import { bins, frontCutout, scooped, small } from "./holders.js";

const cables = [
  [2, 3],
  [2, 2],
  [3, 3],
];
const parts = (names) =>
  names.map(([name, words]) => [
    name + " bin",
    name,
    "Loose parts",
    "component, " + words,
    small,
    scooped,
  ]);

export default {
  id: "electronics",
  name: "Electronics",
  groups: [
    {
      id: "boards",
      name: "Boards",
      // Connectors reach past the board, so these are open bins with room to
      // spare. Sizes: Wikipedia, "List of Arduino boards", and
      // raspberrypi.com/documentation
      items: bins([
        [
          "Arduino Uno bin",
          "Uno",
          "68.6 × 53.3 mm board",
          "Leonardo, R3, R4, microcontroller",
          [[2, 2]],
        ],
        [
          "Arduino Mega bin",
          "Mega",
          "101.6 × 53.3 mm board",
          "2560, Due, microcontroller",
          [[3, 2]],
        ],
        [
          "Arduino Nano bin",
          "Nano",
          "45 × 18 mm board",
          "Micro, microcontroller",
          [
            [2, 1],
            [1, 2],
          ],
        ],
        [
          "Raspberry Pi bin",
          "Pi",
          "85 × 56 mm board",
          "Pi 5, Pi 4, Pi 3, model B, computer",
          [[3, 2]],
        ],
        [
          "Raspberry Pi Zero bin",
          "Pi Zero",
          "65 × 30 mm board",
          "Zero 2 W, computer",
          [
            [2, 1],
            [1, 2],
          ],
        ],
        [
          "Raspberry Pi Pico bin",
          "Pico",
          "51 × 21 mm board",
          "RP2040, RP2350, microcontroller",
          [
            [2, 1],
            [1, 2],
          ],
        ],
      ]),
    },
    {
      id: "cables",
      name: "Cables and chargers",
      items: bins(
        [
          [
            "USB-C cable bin",
            "USB-C",
            "Coiled cables",
            "charger, cord, type-c",
            cables,
          ],
          [
            "Micro USB cable bin",
            "Micro USB",
            "Coiled cables",
            "charger, cord",
            cables,
          ],
          [
            "Lightning cable bin",
            "Lightning",
            "Coiled cables",
            "charger, cord, iPhone",
            cables,
          ],
          [
            "HDMI cable bin",
            "HDMI",
            "Coiled cables",
            "video, cord, DisplayPort",
            cables,
          ],
          [
            "Ethernet cable bin",
            "Ethernet",
            "Coiled cables",
            "network, cord, LAN, RJ45",
            cables,
          ],
          [
            "Audio cable bin",
            "Audio",
            "Coiled cables",
            "headphones, earbuds, cord, jack",
            cables,
          ],
          [
            "Charger bin",
            "Chargers",
            "Plugs and power bricks",
            "adapter, power, wall",
            cables,
          ],
          [
            "USB stick bin",
            "USB sticks",
            "Sticks and adapters",
            "flash drive, thumb drive, memory",
            [
              [2, 1],
              [1, 1],
              [1, 2],
              [2, 2],
            ],
          ],
        ],
        { units: 6 },
      ),
    },
    {
      id: "components",
      name: "Components",
      items: bins([
        ...parts([
          ["Resistors", "ohm"],
          ["Capacitors", "ceramic, electrolytic"],
          ["LEDs", "light, diode"],
          ["Transistors", "MOSFET"],
          ["Diodes", "rectifier"],
          ["ICs", "chip"],
          ["Switches", "button"],
          ["Connectors", "JST, header, Dupont"],
          ["Fuses", "glass, blade"],
        ]),
        [
          "Jumper wire bin",
          "Jumpers",
          "Up to 205 mm in 5 cells",
          "Dupont, breadboard",
          [
            [1, 5],
            [2, 5],
            [2, 3],
          ],
          frontCutout,
        ],
      ]),
    },
    {
      id: "soldering",
      name: "Soldering",
      items: bins([
        [
          "Soldering tip bin",
          "Tips",
          "Any brand",
          "iron, Hakko, T12, T18, C245",
          [
            [1, 2],
            [1, 1],
            [2, 1],
            [1, 4],
          ],
        ],
        [
          "Solder spool bin",
          "Solder",
          "Spools up to 80 mm across",
          "tin, wire, roll",
          [
            [2, 2],
            [2, 3],
          ],
          { units: 6 },
        ],
        [
          "Tweezers bin",
          "Tweezers",
          "Up to 160 mm in 4 cells",
          "SMD, precision",
          [
            [1, 4],
            [2, 4],
          ],
          frontCutout,
        ],
        [
          "Flux and wick bin",
          "Flux",
          "Syringes, pots and braid",
          "desoldering, paste",
          [
            [2, 2],
            [1, 3],
            [2, 3],
          ],
        ],
        [
          "Heat shrink bin",
          "Heat shrink",
          "Tubing up to 120 mm in 3 cells",
          "tube, sleeve",
          [
            [2, 3],
            [1, 3],
            [2, 2],
          ],
        ],
      ]),
    },
  ],
};
