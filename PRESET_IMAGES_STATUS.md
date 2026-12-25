# Preset Preview Images — Swap Status Checklist

Tracks all preset preview assets across the 4 built-in materials (`card-0.5`, `corr-1.6`, `corr-4`, `ply-3`).
- **Pictures (`WebP`)**: every preset, Guided thing, mission and kind is a render of the app's own 3D view at its own default size, 420×280, see-through, no floor shadow (`node tools/render-presets.mjs --out <folder> --quality 0.8 --shadow 0` with the dev server running, then `node tools/sync-preset-renders.mjs --from <folder>`). Cartons with a bottom are drawn from above and from below side by side.
- **Cut Plan**: Pre-baked all-green vector cut plans, shown on hover: one small file per plan in `public/presets/cutplans/<matId>/<hash>.json`, indexed by `src/views/cutPlanIndex.ts`. A card fetches its own plan once it nears the screen. After exporting new combined `public/presets/cutplans-<matId>.json` files, run `node tools/split-cutplans.mjs` to split them (it removes the combined files).
- **Fallback**: Any `⬜` entry (or newly added preset not yet listed here) automatically falls back to `designPicture()`.

## Summary
- **2026-12-20:** all pictures re-rendered from the app (332 files, 1967 KB, the drawn SVGs retired).
- **Main presets:** 83
- **Guided gallery:** 6
- **Missions:** 16
- **Kinds:** 166

## 1. Main presets

| ID | Name | card-0.5 | corr-1.6 | corr-4 | ply-3 |
|---|---|---|---|---|---|
| `archLid` |  | — | — | — | ✅ |
| `basket` |  | — | — | — | ✅ |
| `binRack` | Bin rack | — | — | — | ✅ |
| `birdHouse` | Bird house | — | — | — | ✅ |
| `bookCover` | Book cover | — | — | — | ✅ |
| `bookend` | Half box | — | — | ✅ | ✅ |
| `bottleRack` | Bottle rack | — | — | ✅ | ✅ |
| `caddy` | Cutlery caddy | — | — | — | ✅ |
| `canDispenser` | Can dispenser | — | — | — | ✅ |
| `cardHolder` | Gift-card holder | ✅ | — | — | — |
| `castle` | Castle tower | — | — | — | ✅ |
| `chamferBox` | Chamfered box | — | — | — | ✅ |
| `chest` | Chest | — | — | — | ✅ |
| `clockFace` | Clock face | — | — | — | ✅ |
| `coffinBox` | Coffin box | — | — | — | ✅ |
| `console` | Console | — | — | — | ✅ |
| `counterDisplay` | Counter display box | ✅ | ✅ | — | ✅ |
| `deskSign` | Desk sign | — | — | ✅ | ✅ |
| `diceBox` | Dice box | — | — | — | ✅ |
| `diceTower` | Dice tower | ✅ | ✅ | ✅ | ✅ |
| `dispenser` | Dispenser | — | — | — | ✅ |
| `drawerBox` | Drawer box | ✅ | ✅ | ✅ | ✅ |
| `envelope` | an envelope | ✅ | — | — | — |
| `finLantern` |  | — | — | — | ✅ |
| `flappedBox` | Box with flaps | ✅ | ✅ | ✅ | — |
| `flatCard` | Flat card or tag | ✅ | — | — | — |
| `flexDoor` | Flex-door box | — | — | — | ✅ |
| `flipTop` |  | — | — | — | ✅ |
| `folder` | Presentation folder | ✅ | — | — | — |
| `folderBox` | Folder box | ✅ | ✅ | ✅ | — |
| `frame` | Frame | — | — | — | ✅ |
| `frontOpen` | Open-front box | — | — | ✅ | ✅ |
| `gableBox` | Gable box | ✅ | ✅ | ✅ | — |
| `gameBoard` | Game board | — | — | — | ✅ |
| `gearbox` | Gearbox | — | — | — | ✅ |
| `gridInsert` | Grid insert | ✅ | ✅ | ✅ | ✅ |
| `gridfinityBase` | Gridfinity base | — | — | — | ✅ |
| `heartBox` | Heart box | — | — | — | ✅ |
| `hingedBox` | Box with a hinged lid | ✅ | ✅ | ✅ | ✅ |
| `honeycombRack` | Honeycomb rack | — | — | — | ✅ |
| `hopper` | Hopper | — | — | — | ✅ |
| `insert` | an insert | ✅ | ✅ | ✅ | — |
| `laptopStand` | Laptop stand | — | — | ✅ | ✅ |
| `liddedBox` | Box with a lid that lifts off | ✅ | ✅ | ✅ | ✅ |
| `louvreBox` | Louvred box | — | — | — | ✅ |
| `magazineFile` | Magazine file | ✅ | ✅ | ✅ | ✅ |
| `mailer` | Mailer box | ✅ | ✅ | ✅ | — |
| `motorBracket` | Motor bracket | — | — | — | ✅ |
| `openBox` | Open box | ✅ | ✅ | ✅ | ✅ |
| `organiser` | Organiser | — | — | — | ✅ |
| `pegboard` | Pegboard | — | — | — | ✅ |
| `penCup` | Pen cup | ✅ | ✅ | ✅ | ✅ |
| `penHolder` | Pen holder | — | — | ✅ | ✅ |
| `pillow` | Pillow pack | ✅ | — | — | — |
| `recordRack` | Record rack | — | — | — | ✅ |
| `ringBox` | Ring box | ✅ | ✅ | ✅ | — |
| `rollHolder` | Roll holder | — | — | — | ✅ |
| `rollTop` | Roll-top box | — | — | — | ✅ |
| `roundBox` | Round box | ✅ | ✅ | ✅ | ✅ |
| `roundPolyBox` | Rounded polygon box | — | — | — | ✅ |
| `roundTrapBox` | Rounded trapezoid box | — | — | — | ✅ |
| `scoopOrganiser` | Scoop organiser | — | — | — | ✅ |
| `scoopTray` | Scoop tray | — | — | ✅ | ✅ |
| `shelf` | Shelf | — | — | ✅ | ✅ |
| `showcase` | Showcase | — | — | ✅ | ✅ |
| `sieveStack` | Sieve stack | — | — | — | ✅ |
| `slantedShelf` | Slanted shelf | — | — | ✅ | ✅ |
| `sleeve` | a sleeve | ✅ | ✅ | ✅ | — |
| `slideBox` | Sliding-lid box | — | — | ✅ | ✅ |
| `slotBox` |  | — | — | — | ✅ |
| `spool` | Spool | — | — | — | ✅ |
| `stackBin` | Stacking bin | — | — | — | ✅ |
| `stand` | Stand | ✅ | ✅ | ✅ | ✅ |
| `starBox` | Star box | — | — | — | ✅ |
| `tetrominoBox` | Tetromino box | — | — | — | ✅ |
| `toolHolder` | Tool holder | — | — | — | ✅ |
| `tuckCarton` | Tuck-end carton | ✅ | ✅ | ✅ | — |
| `uBox` | U box | — | — | — | ✅ |
| `wallHooks` | Hooks | — | — | — | ✅ |
| `wallRack` | Wall rack | — | — | — | ✅ |
| `wallSteps` | Wall steps | — | — | — | ✅ |
| `wavyPlanter` |  | — | — | — | ✅ |
| `windowCarton` | Window carton | ✅ | ✅ | — | — |

## 2. Guided gallery

| ID | Name | card-0.5 | corr-1.6 | corr-4 | ply-3 |
|---|---|---|---|---|---|
| `box` | Box | ✅ | ✅ | ✅ | ✅ |
| `box-lid` | Box with a lid | ✅ | ✅ | ✅ | ✅ |
| `carton` | a carton | ✅ | ✅ | — | — |
| `diamond` | Diamond | ✅ | ✅ | ✅ | ✅ |
| `pyramid` | Pyramid | ✅ | ✅ | ✅ | ✅ |
| `round-box` | Round box | ✅ | ✅ | ✅ | ✅ |

## 3. Missions

| ID | Name | card-0.5 | corr-1.6 | corr-4 | ply-3 |
|---|---|---|---|---|---|
| `card-box` | Card box | — | — | — | ✅ |
| `card-stand` | Card stand | ✅ | ✅ | ✅ | ✅ |
| `dice-tray` | Dice tray | ✅ | ✅ | ✅ | ✅ |
| `display-case` | Display case | — | — | — | ✅ |
| `electronics-box` | Electronics box | — | — | — | ✅ |
| `escape-box` | Escape box | — | — | — | ✅ |
| `euro-skiff` | Eurorack case | — | — | — | ✅ |
| `game-insert` | Game box insert | — | — | — | ✅ |
| `game-organiser` | Game organiser | ✅ | ✅ | ✅ | ✅ |
| `led-matrix` | LED matrix box | — | — | — | ✅ |
| `pencil-box` | Pencil box | ✅ | ✅ | ✅ | ✅ |
| `rack-box` | 19-inch rack box | — | — | — | ✅ |
| `sbc-rack` | Computer board rack | — | — | — | ✅ |
| `segment-clock` | Seven-segment clock | — | — | — | ✅ |
| `traffic-light` | Traffic light | — | — | — | ✅ |
| `wall-tray` | Wall tray | — | — | — | ✅ |

## 4. Kinds (the Kind switch)

| ID | Name | card-0.5 | corr-1.6 | corr-4 | ply-3 |
|---|---|---|---|---|---|
| `accordionPad` | Accordion pad | ✅ | ✅ | ✅ | — |
| `angleGuard` | Angle guard | ✅ | ✅ | ✅ | — |
| `archChest` |  | — | — | — | ✅ |
| `archLid` |  | — | — | — | ✅ |
| `autoBottom` | Auto-bottom (crash-lock) | ✅ | ✅ | — | — |
| `basket` |  | — | — | — | ✅ |
| `bellyBand` |  | ✅ | ✅ | ✅ | — |
| `binRack` | Bin rack | — | — | — | ✅ |
| `birdHouse` | Bird house | — | — | — | ✅ |
| `bookCover` | Book cover | — | — | — | ✅ |
| `bookend` | Half box | — | — | ✅ | ✅ |
| `bottleBox` |  | — | — | — | ✅ |
| `bottleRack` | Bottle rack | — | — | ✅ | ✅ |
| `bottleStack` | a bottle stack | — | — | — | ✅ |
| `box` | Box | ✅ | ✅ | ✅ | ✅ |
| `breadBox` | Bread box | — | — | — | ✅ |
| `brimLid` | Brim-lid box | — | — | — | ✅ |
| `caddy` | Cutlery caddy | — | — | — | ✅ |
| `canDispenser` | Can dispenser | — | — | — | ✅ |
| `cardHolder` | Gift-card holder | ✅ | — | — | — |
| `carton` | a carton | ✅ | ✅ | ✅ | — |
| `castle` | Castle tower | — | — | — | ✅ |
| `chamferBox` | Chamfered box | — | — | — | ✅ |
| `chest` | Chest | — | — | — | ✅ |
| `chestHinge` | Integrated-hinge box | — | — | — | ✅ |
| `clampSquare` | Clamping square | — | — | ✅ | ✅ |
| `clockFace` | Clock face | — | — | — | ✅ |
| `closedBox` | Closed box | ✅ | ✅ | ✅ | ✅ |
| `coffinBox` | Coffin box | — | — | — | ✅ |
| `compartmentBox` | Compartment box | — | — | — | ✅ |
| `console` | Console | — | — | — | ✅ |
| `counterDisplay` | Counter display box | ✅ | ✅ | — | ✅ |
| `crashRsc` | Shipping box with a crash-lock bottom | — | ✅ | ✅ | — |
| `crate` | Crate | — | — | — | ✅ |
| `deskSign` | Desk sign | — | — | ✅ | ✅ |
| `diamondEnvelope` |  | ✅ | — | — | — |
| `diceBox` | Dice box | — | — | — | ✅ |
| `diceTower` | Dice tower | ✅ | ✅ | ✅ | ✅ |
| `dispenser` | Dispenser | — | — | — | ✅ |
| `displayTray` |  | ✅ | ✅ | ✅ | ✅ |
| `dividerTray` |  | — | — | — | ✅ |
| `drawer` |  | ✅ | ✅ | ✅ | ✅ |
| `drillStand` | a drill stand | — | — | — | ✅ |
| `easelStand` |  | — | — | ✅ | ✅ |
| `envelope` | an envelope | ✅ | — | — | — |
| `finLantern` |  | — | — | — | ✅ |
| `flatCard` | Flat card or tag | ✅ | — | — | — |
| `flexBox` | Flex box, one door | — | — | — | ✅ |
| `flexDoor` | Flex-door box | — | — | — | ✅ |
| `flipTop` |  | — | — | — | ✅ |
| `flyerStand` | a flyer stand | — | — | — | ✅ |
| `fol` | Full-overlap box (FOL) | — | ✅ | ✅ | — |
| `foldedStrip` |  | ✅ | ✅ | ✅ | — |
| `folder` | Presentation folder | ✅ | — | — | — |
| `folderBox` | Folder box | ✅ | ✅ | ✅ | — |
| `folderBoxFront` | Folder box, lid on the front | ✅ | ✅ | ✅ | — |
| `frame` | Frame | — | — | — | ✅ |
| `frontOpen` | Open-front box | — | — | ✅ | ✅ |
| `gable` |  | ✅ | ✅ | ✅ | — |
| `gameBoard` | Game board | — | — | — | ✅ |
| `gearbox` | Gearbox | — | — | — | ✅ |
| `giftBox` |  | — | — | — | ✅ |
| `gridInsert` | Grid insert | ✅ | ✅ | ✅ | ✅ |
| `gridfinityBase` | Gridfinity base | — | — | — | ✅ |
| `headerCard` | Header card | ✅ | — | — | — |
| `heartBox` | Heart box | — | — | — | ✅ |
| `hexBox` | Hexagon box | ✅ | — | — | — |
| `hexLid` | Hexagon box + lid | ✅ | ✅ | ✅ | ✅ |
| `hingedTray` |  | ✅ | ✅ | ✅ | ✅ |
| `honeycombRack` | Honeycomb rack | — | — | — | ✅ |
| `hopper` | Hopper | — | — | — | ✅ |
| `hsc` | Open-top shipping box (HSC) | — | ✅ | ✅ | — |
| `insert` | an insert | ✅ | ✅ | ✅ | — |
| `insertPlatform` | Insert platform | ✅ | ✅ | ✅ | — |
| `jarRack` | a jar rack | — | — | — | ✅ |
| `keepsake` |  | — | — | — | ✅ |
| `keyBoard` | Key board | — | — | — | ✅ |
| `laptopStand` | Laptop stand | — | — | ✅ | ✅ |
| `laptopWedges` |  | — | — | ✅ | ✅ |
| `lockTray` | Four-corner locking tray | ✅ | ✅ | ✅ | ✅ |
| `louvreBox` | Louvred box | — | — | — | ✅ |
| `magazineFile` | Magazine file | ✅ | ✅ | ✅ | ✅ |
| `mailer` | Mailer box | ✅ | ✅ | ✅ | — |
| `motorBracket` | Motor bracket | — | — | — | ✅ |
| `openSnap` | Open top, snap-lock bottom | ✅ | ✅ | — | — |
| `openTuck` | Open top, tuck bottom | ✅ | ✅ | — | — |
| `osc` | Overlap shipping box (OSC) | — | ✅ | ✅ | — |
| `ovalBox` |  | ✅ | ✅ | ✅ | ✅ |
| `pegboard` | Pegboard | — | — | — | ✅ |
| `pegboardStand` | Standing pegboard | — | — | — | ✅ |
| `penCup` | Pen cup | ✅ | ✅ | ✅ | ✅ |
| `penHolder` | Pen holder | — | — | ✅ | ✅ |
| `phoneStand` | Phone stand | ✅ | ✅ | ✅ | ✅ |
| `pillow` | Pillow pack | ✅ | — | — | — |
| `pinHinge` | Pin-hinge box | — | — | — | ✅ |
| `pinRow` | a pin row | — | — | — | ✅ |
| `planterCrate` |  | — | — | — | ✅ |
| `plaque` | Plaque | — | — | — | ✅ |
| `pliersHolder` | a pliers holder | — | — | — | ✅ |
| `plugLid` | Plug-lid box | — | — | — | ✅ |
| `pocketEnvelope` | Pocket envelope | ✅ | — | — | — |
| `rack` | Rack | — | — | — | ✅ |
| `recordRack` | Record rack | — | — | — | ✅ |
| `ringBox` | Ring box | ✅ | ✅ | ✅ | — |
| `rollEnd` | Roll-end mailer | ✅ | ✅ | ✅ | ✅ |
| `rollHolder` | Roll holder | — | — | — | ✅ |
| `rollLock` | Front-lock mailer | ✅ | ✅ | ✅ | ✅ |
| `rollTear` | Tear-strip mailer | ✅ | ✅ | ✅ | ✅ |
| `rollTop` | Roll-top box | — | — | — | ✅ |
| `rollTopTwo` | Roll-top, two corners | — | — | — | ✅ |
| `rollTuck` | Inner-tuck mailer | ✅ | ✅ | ✅ | ✅ |
| `rolledDrawer` | Rolled drawer box | ✅ | ✅ | — | ✅ |
| `rolledTray` | Rolled-end tray | ✅ | ✅ | ✅ | ✅ |
| `rolledTwoPiece` | Rolled two-piece box | ✅ | ✅ | ✅ | ✅ |
| `roundBox` | Round box | ✅ | ✅ | ✅ | ✅ |
| `roundPolyBox` | Rounded polygon box | — | — | — | ✅ |
| `roundTrapBox` | Rounded trapezoid box | — | — | — | ✅ |
| `rsc` | Shipping box (RSC) | — | ✅ | ✅ | — |
| `rscSnap` | Slotted top, snap-lock bottom | — | ✅ | — | — |
| `rte` | Reverse tuck end | ✅ | ✅ | — | — |
| `rteHanger` | Hanging reverse tuck end | ✅ | ✅ | — | — |
| `scoopBoth` | Scoop at both ends | — | — | — | ✅ |
| `scoopOrganiser` | Scoop organiser | — | — | — | ✅ |
| `scoopTray` | Scoop tray | — | — | ✅ | ✅ |
| `sealed` |  | ✅ | ✅ | — | — |
| `shadowBox` | Shadow box | — | — | — | ✅ |
| `shelf` | Shelf | — | — | ✅ | ✅ |
| `showcase` | Showcase | — | — | — | ✅ |
| `sieveStack` | Sieve stack | — | — | — | ✅ |
| `slantedShelf` | Slanted shelf | — | — | ✅ | ✅ |
| `slantedStack` |  | — | — | ✅ | ✅ |
| `sleeve` | a sleeve | ✅ | ✅ | ✅ | — |
| `slideBox` | Sliding-lid box | — | — | ✅ | ✅ |
| `slotBox` |  | — | — | — | ✅ |
| `snapHanger` | Hanging snap-lock carton | ✅ | ✅ | — | — |
| `spool` | Spool | — | — | — | ✅ |
| `stackBin` | Stacking bin | — | — | — | ✅ |
| `stackNotes` | Stacking notes box | — | — | — | ✅ |
| `stackRack` | Stacking rack | — | — | — | ✅ |
| `stand` | Stand | ✅ | ✅ | ✅ | ✅ |
| `starBox` | Star box | — | — | — | ✅ |
| `ste` | Straight tuck end | ✅ | ✅ | — | — |
| `steHanger` | Hanging straight tuck end | ✅ | ✅ | — | — |
| `sturdyBookend` | Bookend with one side | — | — | ✅ | ✅ |
| `tetrominoBox` | Tetromino box | — | — | — | ✅ |
| `tierRiser` |  | — | — | ✅ | ✅ |
| `toolHolder` | Tool holder | — | — | — | ✅ |
| `toolHoles` | Tool holder with holes | — | — | — | ✅ |
| `tray` | a tray | ✅ | ✅ | ✅ | ✅ |
| `trayLid` |  | ✅ | ✅ | ✅ | ✅ |
| `tuckRsc` | Tuck top, slotted bottom | — | ✅ | — | — |
| `tuckSnap` |  | ✅ | ✅ | — | — |
| `twoPiece` | Two-piece box | — | — | — | ✅ |
| `uBox` | U box | — | — | — | ✅ |
| `uLiner` |  | ✅ | ✅ | ✅ | — |
| `unevenFile` | Uneven file | — | — | — | ✅ |
| `wallDrillBox` | Wall drill box | — | — | — | ✅ |
| `wallHooks` | Hooks | — | — | — | ✅ |
| `wallRack` | Wall rack | — | — | — | ✅ |
| `wallShelf` | Wall shelf | — | — | ✅ | ✅ |
| `wallSteps` | Wall steps | — | — | — | ✅ |
| `wavyPlanter` |  | — | — | — | ✅ |
| `wedge` | Wedge | — | — | — | ✅ |
| `windowCarton` | Window carton | ✅ | ✅ | — | — |
| `wrenchHolder` | Wrench holder | — | — | — | ✅ |
| `zProfile` | Z profile | ✅ | ✅ | ✅ | — |
