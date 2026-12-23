# Grid Stow printing guide

[Back to Grid Stow](README.md) · [Share links](#share-links) · [Parts library](#parts-library) · [Baseplates](#baseplates) · [Boxes](#boxes) · [Risers](#risers) · [Cutouts](#cutouts) · [Magnets](#magnets) · [Project settings](#project-settings) · [Fit test prints](#fit-test-prints) · [Layouts](#layouts) · [Filament palette](#filament-palette) · [Print setup](#print-setup)

## Projects

The **Projects** page lists designs stored in this browser and, when connected, in **My Drive / Gridstow**. Choose **Connect Google Drive** if available. Reconnect after reloading or on another device. **Refresh** updates the list. Disconnecting leaves your files in Drive.

1. Choose **New project**, enter a name and pick **Local** or **Google Drive**. Connect Drive first to enable that destination. Select an existing project by its name, or choose **Rename** beside it to edit the name in the list.
2. Choose **Baseplate**, **Box**, **Riser** or **Cutout** from the large cards to add a new part. If a part is open, choose **Close part** first to bring the cards back. Select a saved part by name or 3D thumbnail to edit it. Empty cutouts display the cutout icon until you import an outline. On smaller screens the list sits above the editor.
3. Click the part name at the top of the Design panel to edit it in place. Press Enter or click elsewhere to save, or Escape to cancel. The project name in the sidebar works the same way. The controls below the selected part also let you rename, duplicate or delete it. **Close part** returns to the large cards without leaving the project. **Reset** restores the current part’s defaults. Each part has independent design and printer settings.
4. Changes autosave to the selected location. Wait for **Saved** before closing the tab. Use **← Projects** to return to the list. If an upload fails, retry or choose **Save local copy** to keep your edits before reconnecting. If another device edited the file, the local copy preserves your version separately.

**Move to Drive** saves a project in Drive before removing the browser copy. **Move to local** saves it in this browser before putting the original in Drive Trash. To keep both, duplicate the project first and move the duplicate.

**Download models** in the sidebar exports several parts for your slicer at once. Tick the parts you want, choose **3MF** or **STL**, then download. Each part uses its own print setup, including the bed size and any baseplate split. Files are named after their parts and arrive in one ZIP, or as a single file when there is only one. A part that cannot be generated is marked with the reason, and the rest still download.

**Save to file**, in the sidebar and beside each project in the list, saves the entire editable project as a `.gridstow` file. **Open file** on the Projects page opens a separate local copy. Older one-part saves open as projects containing that part. Files include traced outlines, labels and settings. Original photos, camera angles and generated meshes are excluded. Back up local projects before clearing site data or leaving a private browsing session.

### Settings and help

The settings most parts need are always in view. The rest are in closed sections such as **Magnets** and **Colors**. The text beside the title tells you what is set, and a click opens the section. A **?** beside a setting explains it. Point at it, tap it, or reach it with the Tab key. A click keeps the text open until you click elsewhere or press Escape.

## Share links

Open a part or a layout, then choose **Share** in the controls below its name in the sidebar and **Copy link**. Whoever opens the link sees what it holds and can choose **Open a copy**. That saves a separate project in their browser, so their edits don’t change yours, and later edits of yours don’t reach them. A shared layout brings its baseplate and every part it uses.

The design is inside the link itself, so there is nothing to sign in to and links don’t expire. That also means you can’t take a link back. Traced outlines and contoured STL pockets make links longer. Grid Stow warns you above 2,000 characters, because some chat apps cut long links short. Above 30,000 it offers a `.gridstow` file to send instead, which opens with **Open file** on the Projects page. Contour heights are rounded down to 0.01 mm in a link.

## Parts library

Choose **Add from library** under the large cards for ready-made boxes, screw bins, and holders for batteries, bits, sockets, memory cards and nozzles. There are also bins and holders for bearings, magnets, O-rings and springs, electronics, hand tools, 3D printing tools, the kitchen, the desk, the junk drawer, the medicine cabinet, the bathroom and sewing. Search by name or size, such as `M3x12` or `1/4 bit`, or open a category on the left. Open **Filters** and tick **Stacking**, **Label**, **Width**, **Depth** or **Height** to narrow the list. Several values of one filter widen it, and different filters combine. Bins for screws, nuts and other small parts come in 1 × 1, 1 × 2 and 2 × 1. Pick the size on the card before you add it. Screws include metric machine screws with socket, button, flat, hex and Phillips heads, and wood screws in metric and inch sizes. Sizes that a long screw can’t lie flat in are left out. Boxes also come in low, standard and tall heights. Untick **Stackable** on a card for a version without a stacking lip, or **Label** for one without text. Trays whose contents stick out above the rim can’t be stacked, so they come without a lip only, and so do the memory card trays. General boxes come in every size from 1 × 1 to 6 × 6, with no label or a blank one, and divided boxes have 2, 3, 4 or 6 compartments. There are also boxes with diagonal dividers and with flat, snap-on, stackable, hinged or latching lids, and [risers](#risers) that lift bins by 1, 2, 3 or 6 U. Risers from the library keep that lift when the project sets a height. Battery holders come upright, for packs of 4 to 24, or as trays where the batteries lie on their sides. The stackable trays are deep enough to keep the batteries below the rim. Mixed screw bins hold four lengths of one size, each with its own label. Bins for long things such as cutlery and pens have a **Finger cutout** in the front wall, which you can untick. The 6-cell lengths need a 256 mm print bed. Click a part to add it to the project. The library stays open, so you can add as many as you need, then choose **Done**. The last part you added shows in 3D. For a cutout, **Edit tray** shows the flat layout.

Each one is an ordinary box, cutout or baseplate, so you can change its size, number of holes, clearance, labels or color afterwards. Pockets follow published maximum sizes plus clearance. Protected lithium cells, sockets and printer hotends vary by brand, so check the fit with one print first. Bambu Lab doesn’t publish the width and depth of its hotends, so those lie flat in roomy bins.

Things that vary by brand, such as cutlery, chargers and cosmetics, get labeled open bins instead of fitted holes. The description on the card says what length fits. 3D prints have fine grooves that are hard to clean fully, so use the kitchen parts for storing things and not for loose food. Wrenches stand on edge in one labeled compartment per size. 1/2 inch impact sockets and most Bambu Lab tools have no published sizes, so they get open bins too. **Angled holders** for bits and sockets have a sloped top, so the sizes face you. Their size, walls and labels are fixed, because the shape follows from the holes. Magnets and colors can still change. They can't be stacked. Magnet holders keep 6 mm between stacks, because closer stacks can pull each other out. Turn each stack so that it faces the same way as its neighbors.

### Drawer baseplates

**Drawer baseplates** in the library are ready-made for common furniture. Drawers vary by a few millimeters and between versions, so measure yours at the bottom before you print, then correct the size under **Dimensions**. Each plate is 1 mm smaller than the inside size listed here. Drawers wider than 12 cells come as a left and a right half. Add both and place them side by side.

| Drawer                                          | Inside, mm            | Where the size comes from                                                                                                                                                                                                                                  |
| ----------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| IKEA ALEX 36 × 70 cm, 5 drawers                 | 295 × 522             | [Measured by a maker](https://makerworld.com/en/models/667417-gridfinity-baseplate-for-ikea-alex). [IKEA](https://www.ikea.com/au/en/p/alex-drawer-unit-white-40473549) lists 52 cm of depth                                                               |
| IKEA ALEX 36 × 116 cm, 9 drawers                | 295 × 422             | [Published measurements](https://gridfinitylayouttool.com/gridfinity-ikea-alex). [IKEA](https://www.ikea.com/gb/en/p/alex-drawer-unit-with-9-drawers-white-90486139/) lists 42 cm of depth                                                                 |
| IKEA ALEX 67 × 66 cm on castors                 | 600 × 422             | [Measured by a maker](https://www.printables.com/model/1178259-gridfinity-base-for-ikea-alex-wide-drawer-a1-minip), who also found 605 mm wide ones. [IKEA](https://www.ikea.com/au/en/p/alex-drawer-unit-on-castors-white-30485425/) lists 42 cm of depth |
| IKEA MAXIMERA 40 × 60, 60 × 60 and 80 × 60 cm   | 280, 480 or 680 × 504 | [IKEA](https://www.ikea.com/se/en/customer-service/knowledge/articles/2f2d5df3-50gg-4939-gfef-150779b2c4e2.html)                                                                                                                                           |
| IKEA MAXIMERA 60 × 37 and 80 × 37 cm            | 480 or 680 × 309      | [IKEA](https://www.ikea.com/se/en/customer-service/knowledge/articles/2f2d5df3-50gg-4939-gfef-150779b2c4e2.html)                                                                                                                                           |
| IKEA HELMER 28 × 69 cm                          | 231 × 388             | [Published measurements](https://gridfinitylayouttool.com/gridfinity-ikea-helmer). [IKEA](https://www.ikea.com/ie/en/p/helmer-drawer-unit-on-castors-white-10251045/) lists 39 cm of depth                                                                 |
| IKEA HELMER 28 × 65 cm                          | 220 × 370             | [IKEA](https://www.ikea.com/gb/en/p/helmer-drawer-unit-on-castors-white-00619902/), rounded to 1 cm                                                                                                                                                        |
| IKEA KALLAX insert with 2 drawers               | 273 × 304             | [Published measurements](https://gridfinitylayouttool.com/gridfinity-ikea-kallax), 273–275 × 304–307                                                                                                                                                       |
| IKEA MALM 80 × 100 cm, 4 drawers                | 718 × 428             | [Published measurements](https://gridmint.net/en/templates/ikea-kallax-malm/). [IKEA](https://www.ikea.com/de/en/p/malm-chest-of-4-drawers-black-brown-30403566/) lists 72 × 43 cm                                                                         |
| Milwaukee Packout 3-drawer tool box, 48-22-8443 | 413.9 × 317.5         | [Retailer’s specifications](https://www.zoro.com/milwaukee-tool-packout-3-drawer-tool-box-polymer-blackred-22-14-in-w-x-16-14-in-d-x-14-14-in-h-48-22-8443/i/G700719735/)                                                                                  |

Plates with room for it end in [half cells](#baseplates) on the right and front. Turn **Half cells** off on the part if you only use whole-size boxes. The left and right halves of wide drawers have whole cells only.

The 60 cm deep MAXIMERA drawers are exactly 12 cells deep, so the plates stay just short of 12 rows. If yours measures a little more than 504 mm, enter 504 mm for the twelfth row.

### My library

Choose **Save to my library** below the selected part in the sidebar to reuse it in any project. It saves a copy, so later edits in the project don’t change the library. Save the part again under the same name to replace the copy. Your parts are listed first in **Add from library**, under **My library**, where you can also rename and delete them. Projects that already use a part keep it.

A saved part follows the settings of the project you add it to. Magnets or a height that you set on the part itself stay as they are.

Your library is stored in this browser. To use it elsewhere or keep a backup, open **My library** and choose one of these:

- **Export** saves every part to one `.gridstowlib` file. **Import** adds the parts from such a file. It skips parts you already have and never replaces any.
- **Sync with Google Drive** keeps the library in **My Drive / Gridstow** as well. On another device, connect the same account to get your parts there. Changes made on both devices are combined, and the latest change to a part wins. Reconnect after reloading the page to keep syncing.

## Baseplates

Choose 1–12 grid cells per axis or select **Dimensions** and enter a footprint in millimeters, centimeters, meters, inches, or feet. Use decimal values from 42 mm to just under 546 mm per side. That is 1–12 cells of the project’s [grid size](#project-settings) plus leftover space of less than one cell. Switching units preserves the size. The preview stores dimensions to 0.001 mm and fits the largest whole grid at a 42 mm pitch. Center splits extra space evenly. Left or Right places all X padding on the opposite edge. Back or Front does the same for Y, with Front at the bottom in Top view.

Turn on **Half cells** to end the grid in half a cell wherever the leftover space has room for one, which is 21 mm on the standard grid. Half cells sit along the right and front, and only boxes with [half-cell sizes](#boxes) fit in them. With **Grid cells**, sizes then go in steps of 0.5 cells. When a plate is split for printing, the half cell stays on the last piece.

**Lightweight** is the default open frame with a 5 mm rim. **Solid** closes the bottom. **Ultralight** keeps the open frame and seating ledge but lowers the rim to 2.2 mm. It gives bins less side support and works best on a flat surface. A single 5 × 4 Ultralight plate has about 40% less model volume than Lightweight. Actual filament use depends on slicer settings.

### Carrying trays

Turn on **Carrying tray** under **Walls and handles** to put walls around a baseplate, so you can carry your boxes without them sliding off.

- The walls stand outside the grid. Cells, leftover space and layouts stay the same, and the Footprint shows the outer size. Boxes have about 1 mm of space beside the walls, so they lift straight out.
- **Wall height** runs from 14 to 168 mm and is measured like a box. A 42 mm wall is level with a 6 U box without a lip.
- **Handles** stand 40 mm above two opposite walls. The opening is up to 80 mm wide and 28 mm high, and it needs a side at least 78 mm long. Next to a handle, use boxes no higher than the walls, so your fingers fit. The openings narrow toward the top to print without supports.
- **Plate style** switches to Solid when you turn the walls on. Lightweight also works for light loads, but its open floor bends more. Ultralight is too thin for a tray.
- A tray prints in one piece, because a loaded tray could come apart at a dovetail. On a 256 mm bed, that is up to 5 whole cells per side on the standard grid, or 5.5 with half squares.

Grid Stow doesn’t calculate how much weight a tray can carry. That depends on the filament and print settings, so try a loaded tray low over a table first.

Drag to orbit above and below the plate. Underside jumps to a straight-on bottom view. Scroll to zoom, and right-drag to pan. On touchscreens, pinch to zoom or use two fingers to pan. Fit to view resets the camera. Reset restores all defaults.

## Boxes

Choose 1–12 cells per axis. A box has rounded corners and one foot per cell. It starts as one open compartment. **Scooped front** and **Finger cutouts** are under **Finger access**, and the walls, floor and half-cell sizes under **Thickness and half cells**.

- **Half-cell sizes** lets the width and depth go in steps of half a cell, from 0.5 cells. The box gets four small feet per cell instead of one, so in a layout it can also sit halfway between two cells of an ordinary baseplate. Turn it on for a whole-size box to place it between half-size ones. A side that is only half a cell wide can slide in its socket until another part fills the other half. A label shelf needs more depth than half a cell on the standard grid.
- **Height** accepts U, mm, cm, m, inches or feet. The body ranges from 14 to 168 mm (2–24 U). Changing units preserves the model, so fractional U values are possible.
- **Stacking lip** adds a 3.8 mm rim for another box of the same footprint. In U mode, 6 U gives a 42 mm body and a 45.8 mm overall height with the lip. Physical units specify the overall height including the lip. Toggling the lip in physical units adjusts the body within its limits. The seating profile follows the [Gridfinity community reference](https://gridfinity-docs.securedev.codes/reference/specification.html).
- **Compartments** splits the box into up to 12 columns and 12 rows of equal size. Dividers are as thick as the walls. The size next to the heading is the inside of each compartment, which must be at least 10 mm each way. Dividers reach the rim, or stop just below it to leave room for a stacked box or a label shelf.
- **Diagonal** dividers run at an angle, so long tools fit in a shorter box. Choose **Diagonal** under Compartments, then set 2–12 compartments, an angle of 15–75° from the front wall and which way the dividers lean when seen from the front. The size next to the heading is the space between two dividers, which must be at least 10 mm. The compartments at two of the corners are triangles. Your columns and rows come back when you switch to **Straight**.
- **Scooped front** curves the floor up to the front of every row, so you can slide small parts out with a finger. With a stacking lip, it also thickens the front wall so parts don’t catch under the lip.
- **Finger cutouts** open the walls from the rim down, so you can reach in and lift out pens, cutlery or tools. Pick any of the four walls, then set the width (8–200 mm) and the depth from the rim (8–160 mm). Every compartment along a wall gets its own cutout, or one in the middle if the dividers are diagonal. Cutouts shrink to leave posts beside them and 3 mm of wall above the floor, and the size next to the heading is what you get. With a scooped front, the scoop leads right up to the front cutout.
  Some options need the same wall: a label shelf or hinge needs the back, a latch needs the front, and a snap-on lid grips the left and right. Flat and stackable lids work with cutouts on any wall. A cutout also leaves a gap in the stacking lip, and layouts check that a smaller box on top still has something to rest on.
- **Label shelf** adds a horizontal ledge inside the back wall. Choose Blank for a sticker, Engrave for a 0.6 mm recess, or Raised for 0.6 mm relief. The raised shelf sits 0.6 mm lower to preserve stacking clearance. Pick a **Picture** to print a small outline to the left of the text, such as a bolt from the side and the top. In a box with several columns, separate texts with `|` to label each one, as in `M3x8 | M3x12`. Text supports up to 40 characters subject to available space and uses the Helvetiker Bold outlines bundled with Three.js. The shelf sits below the mating foot.

### Lids

Open **Lid** and turn it on to print a lid with the box. It is a second piece with its own file, already turned the way it should print. The preview shows it raised above the box, and layouts show it closed. The box height stays the same and the lid adds to it.

| Lid type                | On a box without a stacking lip                                                    | On a box with a stacking lip                                                 |
| ----------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **Flat**                | Reaches 4 mm into the box. Adds 2 mm.                                              | Drops into the lip. Adds 5.2 mm.                                             |
| **Stackable**           | Not available                                                                      | Has its own lip, so another box can sit on top. Adds 7 mm (1 U).             |
| **Snap-on**             | Ridges click into grooves in the left and right walls. Adds 2 mm.                  | Springy fingers hook under the lip. Needs walls up to 2 mm. Adds 7 mm (1 U). |
| **Hinged**              | Opens at the back. Adds 5.5 mm.                                                    | Not available                                                                |
| **Hinged with a latch** | Also clicks shut at the front. Needs a box at least 21 mm (3 U) high. Adds 5.5 mm. | Not available                                                                |

If a type isn't available, you get a flat lid until you change the stacking lip. **Gap on each side** is the play between lid and box. It starts at 0.2 mm. Raise it if the lid is tight, or lower it if it rattles.

Hinges turn on a piece of 1.75 mm filament. Line up the lid, push the filament in from the side and trim it to the width of the box. The open lid stays within the box's own cells up to 90°. To open a latch, pull the bottom of the tab toward you.

The lids have not been test printed yet. Print a small box with its lid first, such as 1 × 1 cells and 3 U high, using the filament you plan to use. Snaps and latches bend a little each time, so PETG lasts longer than PLA.

The total footprint is 0.5 mm smaller than the grid in each axis. Height includes the 4.75 mm feet. Wall and floor thicknesses are independently adjustable from 0.8 to 3 mm. The floor thickness is measured above the feet.

Boxes use the same WebAssembly geometry for preview and 3MF. Each prints as one part, plus a lid if it has one. Print setup checks the XY footprint and margin and can rotate the box on a rectangular bed. Check the Z limit on custom printers.

### Box colors

The Body and Text pickers set filament colors. Raised text uses a separate 0.6 mm relief. Engraved text keeps the 0.6 mm recess with a contrasting 0.6 mm inlay underneath. Enable **Top color band** to color the top portion of the box, measured down from the highest point including the stacking lip. The band defaults to 3 mm and includes any shelf material within that height. Text takes precedence. Matching colors share a filament slot.

Grid Stow writes standard 3MF files directly. Boxes and cutouts include named parts and colors without printer, filament or slicing profiles. Some slicers require manual filament assignment. Baseplate colors remain preview-only.

## Risers

A riser lifts a short bin so that it ends level with taller ones. It sits in a baseplate like a box and has a socket on top of every cell, so it holds one large bin or several small ones. It is open in the middle to save filament and prints without supports.

- **Size** is 1–12 cells per axis.
- **Riser** is how far bins are lifted, from 7 to 168 mm (1–24 U). The rim around the sockets adds 3.8 mm, like a stacking lip.
- **Bin on top** is the height of the short bin. The note below the heights tells you how tall a bin the two together match. For example, a 3 U bin on a 3 U riser ends level with a 6 U bin.
- **Wall thickness** runs from 0.8 to 3 mm. Neighboring cells share one wall.
- **Magnet holes** go under the feet and in the sockets, so magnets hold the riser to the baseplate and the bin to the riser. Thick magnets need a taller riser.

If the [project settings](#project-settings) set a height, a new riser makes up the difference between its bin and that height. Risers can stack on each other and on bins with a stacking lip.

## Cutouts

For a quick version with pictures, see [Turn a photo into a tool tray](README.md#turn-a-photo-into-a-tool-tray). In the app, **How to make a cutout** at the top of the cutout panel opens a picture guide to each step.

1. Place separated, contrasting objects on white paper over a darker background. Leave all corners visible and keep objects at least 3 mm from the edges. Use diffuse lighting and photograph from above. A greater camera distance reduces scale errors from object height.
2. Choose **Cutout → Upload image**. HEIC and HEIF photos up to 40 MB and 64 megapixels are decoded in memory in your browser. Other formats such as JPEG and PNG use the browser decoder. Select US Letter (default), US Legal, A4, A3 or custom dimensions in mm. Check width and height against the orientation in the photo. Drag the four dots to the paper corners before importing. From the keyboard, press Tab to reach a dot, move it with the arrow keys and hold Shift for bigger steps.
3. Each detected outline becomes an independent cavity. Import aligns each silhouette’s long axis with Y. Nearly symmetric silhouettes keep their photographed orientation. Interior holes are filled. Add more photos or duplicate objects for up to 64 objects. OpenCV processes grayscale pixels in a local worker. The project stores the traced outlines and layout. The original photos stay in memory.
   For parts that are hard to photograph, choose **Rectangle**, **Circle**, **Hexagon** or **Slot** and type the measured size. Hexagons are measured across the flats, like bits and nuts. Slots have round ends, for pens and similar parts. No photo is needed. These pockets work like traced ones, so you can mix both in one tray and set depth, clearance, rotation and finger recesses. Enter the size of the part itself, because clearance is added on every side. A new pocket finds free space again while you size it. If you resize it later and it turns red, drag it clear or choose **Auto arrange**.
   For bits, sockets or batteries, choose **Hole grid** to place a whole set at once. Pick a hole shape and size, then set the columns, rows and the wall left between holes. The grid moves, rotates and duplicates as one object. A grid can have up to 20 × 20 holes and a tray up to 800 grid holes. Finger recesses are not available for grids.
   If you have a 3D model of the part, choose **Upload STL**. Click a face to turn it down, drag the colored rings or use the 90° buttons, or focus the preview and press the arrow keys, until the part sits the way you want to store it. Set **Cutaway depth** to how far its lowest point sinks into the tray. It starts at half the part's height. The part drops in from straight above, so the pocket walls follow its outline and the floor follows its underside. Through-holes and gaps narrower than 2 mm are bridged so they don't leave fragile posts. STL files carry no units, so check the part size shown and change **File units** if it looks wrong. You can edit the depth later like any other object. **Change orientation** is available until you close or reload the page, and restores the size from the file. The project stores the outline and contour, not the STL file. Files can have up to 1 million triangles.
4. Check the detected width against a known measurement. Editing Width proportionally rescales both axes using the aligned silhouette before layout rotation or clearance. The default clearance adds 0.5 mm **per side**. Each object has one uniform depth, except STL parts, whose floor follows the part up from that depth. Automatic finger recesses use an opposing pair. Manual mode places one circle using offsets from the object center in its aligned orientation, positive right and down.
5. Drag objects or use **Auto arrange**. New pockets go into free space and leave the rest of your layout alone. The tray grows to the right or front if there is no room. **Auto arrange** repacks everything and may rotate objects. The packer tries different grid widths, sorting orders and rotations, including straightening angled tools. It minimizes cell count among the bounding rectangle layouts it finds. Manual positioning can nest irregular shapes more closely. Click a shape to open its object controls. Drag the shape to position it or drag the round handle around the circle to rotate it. For an exact spot, open **Position and rotation** and type the center’s distance **From left** and **From top**. Manual placement keeps the current footprint as a minimum and respects edge margins. Position buttons align the selected opening, including its finger recesses. **Fit tray** shrinks and centers the whole layout without changing the relative positions or angles. Red outlines indicate insufficient spacing and block export.
6. Choose a **Solid block** with feet and an optional stacking lip, or a **Removable insert** for a straight-sided box. Insert dimensions account for the host wall and clearance on each side. Check the narrowest opening and usable height of the host box, especially with lips or shelves. With **Automatic height** enabled, the deepest recess plus minimum floor sets insert height. Blocks also include feet and round up to whole 7 mm units, with a minimum of 2 U. Turn it off to enter a height in U, mm, cm, m, inches or feet. In U the lip adds 3.8 mm. Physical units include the lip in the overall height. Object depths and clearances stay in mm. If the floor is too thin, increase the height or re-enable automatic sizing.
7. Inspect **Preview in 3D**, then use **Print setup** to check bed fit and download a 3MF or STL. Calibration corrects the paper plane only. Check the fit with a test print before printing a large organizer.

### Cutout colors and labels

Under **Colors**, choose the body and text colors. Enable **Top color band** to set a separate color and thickness for the upper portion of either a block or an insert. Thickness starts at the highest point. With a stacking lip, use more than 3.8 mm to bring the band down onto the flat surface.

After importing an object, choose **Labels → Add label**. Type the text, drag it on the layout and drag the corner handle to resize it proportionally. Set a precise text height, position or rotation in the side panel. Each label has its own placement, size and angle. All labels share the text filament. Choose a style for each label. **Flush** is a level 0.6 mm inlay. **Engraved** recesses the lettering 0.6 mm with a contrasting floor. **Extruded** raises the text 0.6 mm above the flat surface and may interfere with stacking. The band height is measured from the body or lip independently of raised text. Check thin lettering in your slicer before printing.

**Find space** looks for an open area. If needed, **Add a row** extends the tray at the front and places the selected label there. Red boxes indicate a conflict with the edge, a cutout, a finger recess or another label. Resolve these before export. Check label positions again after repacking or resizing the layout. Use up to 32 single-line labels with up to 40 supported characters each.

Cutout 3MF exports use the same color workflow as boxes. Check filament assignments in the slicer. Fit-test sheets omit colors and lettering.

### Fit test

In **Cutout → Print setup**, enable **Print a flat test sheet**. Choose two or three layers and enter your layer height. The preview and download use the current footprint, object clearances and finger openings as through-holes. The sheet has no feet or lip. Two layers at 0.20 mm give a 0.40 mm sheet. Set both first and regular layer heights to the chosen value in your slicer, keep 100% scale and confirm the layer count before printing. This checks the outline only. Turn the option off to export the full part.

## Magnets

Baseplates, boxes, risers and solid cutout blocks each have a **Magnets** section. Turn on **Magnet holes** to add four holes per cell, 8 mm from the edges of the cell. Use the setting on the baseplate and on the parts that sit on it so the magnets face each other. Holes are off by default.

- **6 × 2 mm** is the [Gridfinity standard](https://gridfinity.xyz/specification/). Its holes are 6.5 mm wide and 2.4 mm deep. **6 × 3 mm** and **5 × 2 mm** use the same 0.5 mm of extra width and 0.4 mm of extra depth.
- **Other** lets you enter the magnet's diameter (2–8 mm) and thickness (1–4 mm), and the extra width and depth of the hole. Reduce the extra width for a tighter fit. Holes can be up to 8.5 mm wide.

In boxes and blocks the holes open at the bottom of the feet, so the outside size and inside depth stay the same. In baseplates they open upward under each corner of a bin. The plate gets thicker underneath to leave 0.8 mm below the magnets. With 6 × 2 mm magnets, unsplit Lightweight and Ultralight plates grow by 2.85 mm and Solid by 1.2 mm. Plates with dovetails already have that room. Open frames keep their opening, with a pad in each corner.

Risers have both kinds of holes, and need no extra height for 6 × 2 mm magnets.

Boxes with half-cell sizes hold one magnet in each small foot. The holes line up with the baseplate when the back left corner of the box, as designed, sits on a grid line. **Fit check** tells you when a box needs turning. Removable inserts have no feet, so add the magnets to the box that holds them. Glue the magnets in unless they fit tightly. Before gluing, check that every magnet in the bins attracts the one below it in the plate. **Download fit test** under dovetail connectors includes the magnet holes, so you can try the fit on two cells first.

## Undo and redo

Use the arrows next to **Projects** at the top, or press **Ctrl/Cmd + Z** to undo and **Ctrl/Cmd + Shift + Z** to redo. **Ctrl + Y** also redoes. This covers every change to the open project: adding, editing, renaming and deleting parts and layouts, and the project settings. Dragging a slider or typing in one field counts as one step. If the change was in another part or layout, that one opens so you can see it.

You can go back up to 100 steps. The steps are forgotten when you close the project or reload the page. Moving or deleting whole projects can't be undone here. While you are typing in a field, the shortcut undoes your typing first.

## Project settings

Open the **Project settings** section in the project sidebar to set magnets, height and grid size once for the whole project. Magnets and height change right away. A new grid size waits until you choose **Change grid size**. New and existing parts follow them unless you change the setting on a part, for example to turn magnets off for one box. **Restore project default** then appears on that part and makes it follow the project again. To replace the parts' own values too, choose **Also change** below the setting.

- **Magnet holes** apply to baseplates, boxes and solid cutout blocks.
- **One height for all** applies to boxes and solid cutout blocks, and [risers](#risers) lift their bin to it. It includes the feet but not the 3.8 mm stacking lip. A cutout with a deeper pocket grows in 7 mm steps until the pocket fits. Removable inserts keep their own height.

- **Grid size** is the width of one cell, from 30 to 60 mm. The standard is 42 mm, and parts for another size won't fit standard Gridfinity bins and baseplates. It applies to every part, so it can't be changed on a single one. The cells stay square.

When you change the grid size, boxes and baseplates counted in cells keep their number of cells. Baseplates made with **Dimensions** keep the size of your drawer if it fits in 12 cells per side plus less than one cell of leftover space. Longer sides are cut to 12 cells. Pockets keep their real size, so a cutout can need more or fewer cells. Parts from the library adapt the same way. Check your cutouts and layouts afterwards.

Projects made before these settings existed look the same until you change something. Their boxes keep their own heights.

## Fit test prints

Choose **Print a fit test** in the project sidebar to check your printer and filament before a big print. It makes up to three small pieces that print together. Switch off the ones you don't need. Print them with the same filament and slicer settings as the final part.

- **Magnet holes** has up to seven widths for your magnet size, numbered 0.1 to 0.7. The number is how much wider the hole is than the magnet. Holes on top match a baseplate and holes underneath match the feet of a box. Push a magnet into both. Then choose **Other** as the magnet size in [Project settings](#project-settings) and enter the best number as **Extra width**.
- **Pockets** has five pockets, 5 mm deep and numbered 0.1 to 0.5, for a screwdriver bit, a battery, or a round or hexagonal object of 4 to 20 mm. The number is the clearance on each side. Enter the best one as **Clearance** for objects in a cutout.
- **Label** shows your text and picture raised and engraved, at the size they get on a box one cell wide. It prints in one color.

To check the outlines of a whole tray, use the [flat test sheet](#fit-test) in the cutout's print setup. Dovetails have their own fit test under [Print setup](#print-setup).

## Layouts

A layout shows how your printed parts will sit and stack in the drawer. Choose **New layout** in the project sidebar, then pick one of the project’s baseplates. A project can hold several layouts, each with a small 3D picture beside its name. Use the controls under the open layout to rename, duplicate, delete or close it. Layouts save with the project, including Drive and downloaded `.gridstow` files.

- Click a part to add it to the current layer, or drag it onto the plate. If that layer has no room, the part goes on the next one that can hold it. Add the same part as often as you plan to print it. Drag parts to move them. Anything stacked on top moves along.
- Drop a part on a bin with a stacking lip to stack it. The **Layer** slider turns everything above the chosen layer see-through grey. Choose **Hide layers above** under the slider to remove those parts from view. The slider stops at the highest layer in use.
- Select a part to rotate, repeat or remove it. Click it, or pick it from the **Placed parts** list. The selected part turns green.

| Hotkey                                       | Action                                                                                  |
| -------------------------------------------- | --------------------------------------------------------------------------------------- |
| Arrow keys                                   | Move the selected part. It skips spots where it wouldn’t seat and can climb onto a bin. |
| **R**                                        | Rotate 90°, also while dragging a part                                                  |
| **D**                                        | Add another of the same part                                                            |
| **Delete** or **Backspace**                  | Remove                                                                                  |
| **Shift + ↑ / ↓** or **Page Up / Page Down** | Change layer                                                                            |
| **H**                                        | Hide or show the layers above                                                           |
| **T**                                        | Switch between 3D and top view                                                          |
| **Esc**                                      | Deselect, or cancel a drag                                                              |
| **Ctrl/Cmd + Z**                             | Undo                                                                                    |
| **Ctrl/Cmd + Shift + Z**                     | Redo                                                                                    |

The letter keys work while the drawer has focus. Click the drawer or add a part with the mouse to focus it. **Hotkeys** in the corner of the view shows the same list.

**What to print** counts how many copies of each part the layout needs, plus its baseplate. Select a name to open that part and its print setup. It also shows about how much [filament](#filament-estimate) each part and the whole layout need.

A part can’t be dropped where it won’t seat. Every cell needs support from risers or parts that have a stacking lip and end at the same height. For example, two stacked 3 U bins and one 6 U bin can carry a bin across both. A small bin in the corner of a larger open box would tip in, so it is refused. Extruded labels block stacking.

**Half-cell sizes:** Boxes that use them move in steps of half a cell. Whole feet can’t sit between grid lines, in a half cell of the baseplate, or across the edge of a part below.

**Fit check** also lists parts that rest safely but can slide because the lip holds only some sides. Fill the open space beside them to lock them in. If you change a part later, its layouts update and conflicts turn red. Removable inserts have no feet and can’t be placed. The checks use nominal dimensions. **Tallest stack** counts from the bottom of the feet to the highest lip and excludes the baseplate.

### Auto-fill a drawer

Choose **Auto-fill a drawer** when you start a layout, or **Auto-fill drawer** above its parts later. Pick one of the project’s baseplates, or enter the inside width and depth of a new drawer. Then set how many of each part you want. The preview updates as you type and lists what was left out and why.

- **Inside height** is optional. With it, nothing ends up taller than the drawer, counting the baseplate and stacking lips.
- Parts go side by side first. Turn on **Stack parts that don’t fit side by side** to put the rest on parts with a stacking lip.
- Half-size boxes go side by side where they can, so they hold each other in place.
- Parts keep the direction you designed them in when they can, so labels face the front.

**Use this layout** places the parts. A new drawer also adds its baseplate to the project, centered in the drawer. The result is a normal layout, so you can move, add or remove parts. Filling a layout again replaces its parts, and **Undo** brings them back.

When not everything fits, Auto-fill covers as much of the baseplate as it can. It may not find the best answer for a very full, large drawer.

## Filament palette

Click a color swatch to choose from 53 generically named colors. The palette combines [PLA Basic](https://store.bblcdn.com/s7/default/1084369ef84345bbaa5d704a492954e0/Bambu_PLA_Basic_Hex_Code.pdf) and [PLA Matte](https://bambulab-us.myshopify.com/products/pla-matte?variant=41078280159368) hex values, with duplicate colors shown once. The palette is bundled locally. Box, Riser and Cutout use the chosen hex values in their previews and 3MF color metadata. Baseplate uses the selection for preview only. Screen colors are approximate. Check filament assignments in the slicer before printing.

## Print setup

Choose a Bambu Lab preset (X2D, P1S, A1 mini) or enter custom bed dimensions in millimeters under **Print bed**. These are nominal rectangular build areas only. Set an edge margin for additional space. Verify printer keep-out zones, brims and other slicer settings separately.

The planner cuts between whole cells and retains exterior padding. It minimizes the number of pieces in a rectangular grid with a common print orientation. It can rotate all pieces by 90° on rectangular beds. Under **Splitting and connectors**, choose balanced strips or fill from either corner, and optionally limit the number of cells per piece on each axis. Each piece uses one bed. The all-pieces preview separates pieces for inspection. Select a plate to see the bed outline and its actual print orientation.

Dovetails add 3 mm of depth at each male edge and are included in bed checks. They use a 3 mm lower layer for an overall height of 5.2 mm on Ultralight split parts and 8 mm on the other styles. Magnets thicker than 2 mm can add to that. The XY gap is measured perpendicular to each angled face and at the tab tip. Choose Snug (0.15 mm), Standard (0.20 mm), Loose (0.30 mm), or enter 0.05–0.50 mm. These are starting values. A 2 mm tab sits under a 2.4 mm socket ceiling. The vertical gap stays at 0.4 mm to allow for bridge sag. The first 0.25 mm of the socket flares out to help insertion. In design orientation, start at the back left, lower each neighboring socket onto the tab, and work row by row. The joint resists lateral separation and allows vertical removal. Enable dovetails and select **Download fit test** for two single cells in a 91 × 42 mm layout on the standard grid with the current plate style and gap. Print flat with the same material, first layer and settings as the final parts. Increase the gap if tight, decrease if loose. Check for first-layer spread and sag under the socket if the parts do not seat fully. Verify fit on your printer before committing to a large layout.

Select **Generate and download** or **Download fit test**, then choose **3MF** or **STL**. Use 3MF for named parts and colors on boxes and cutouts. Binary STL contains geometry only. Import it in millimeters. Raised and engraved lettering remain visible, while flush text and color bands disappear. Split baseplates download as a ZIP with one file per plate in the selected format. Numbers run left to right, back row first. Baseplates export as model files without machine or slicing settings. The baseplate Design tab uses a fast visual approximation. Print setup and export share the WebAssembly solid geometry. Profiles are experimental and have not been physically tested.

### Filament estimate

Print setup shows about how much filament a part needs, in grams and meters. For a split baseplate, select a plate to see that plate alone. The estimate assumes PLA on a 1.75 mm spool, two walls, five top and three bottom layers at 0.2 mm, and 15% infill. It leaves out purging between colors, supports and brims. In test slices with those settings it came within about 12% of PrusaSlicer. Your slicer shows the exact amount for your own settings.
