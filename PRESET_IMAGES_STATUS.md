# Preset Preview Images — Swap Status Checklist

Tracks all preset preview assets across the 4 built-in materials (`card-0.5`, `corr-1.6`, `corr-4`, `ply-3`).
- **Tier 1 (`WebP`)**: Main presets, Guided gallery, and Missions (`420×280` transparent WebP).
- **Tier 2 (`SVG`)**: Sub-variant switches (clean architectural SVG).
- **Cut Plan**: Pre-baked all-green vector cut plans, shown on hover: one small file per plan in `public/presets/cutplans/<matId>/<hash>.json`, indexed by `src/views/cutPlanIndex.ts`. A card fetches its own plan once it nears the screen. After exporting new combined `public/presets/cutplans-<matId>.json` files, run `node tools/split-cutplans.mjs` to split them (it removes the combined files).
- **Fallback**: Any `⬜` entry (or newly added preset not yet listed here) automatically falls back to `designPicture()`.

## Summary
- **12 December 2026:** the previews of `binRack`, `slantedShelf`, `scoopOrganiser`, `laptopStand`, `stand` (ply-3, corr-4) and `showcase` (now the tier riser; the coin display is `showcaseCoin.webp`) are renders of the app's own 3D view, with their cut plans rebuilt from the app's export; the variants `standRack`, `slantedStack` and `laptopWedges` have their own renders.
- **Main presets (WebP):** 134 / 134
- **Guided gallery (WebP):** 22 / 22
- **Missions (WebP):** 28 / 28
- **Sub-variants (SVG):** 124 / 124
- **Pre-baked Cut Plans:** 4 material JSONs generated ✅

## 1. Main Presets (Tier 1 · WebP)

| Group | Card ID | Name | card-0.5 | corr-1.6 | corr-4 | ply-3 |
|---|---|---|---|---|---|---|
| boxes | `openBox` | Open box | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` |
| boxes | `liddedBox` | Box with a lid that lifts off | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` |
| boxes | `hingedBox` | Box with a hinged lid | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` |
| boxes | `roundBox` | Round box | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` |
| boxes | `penCup` | Pen cup | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` |
| boxes | `drawerBox` | Drawer box | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` |
| boxes | `magazineFile` | Magazine file | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` |
| boxes | `ringBox` | Ring box | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | — |
| boxes | `folderBox` | Folder box | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | — |
| cartons | `windowCarton` | Window carton | ✅ `WebP` | ✅ `WebP` | — | — |
| cartons | `tuckCarton` | Tuck-end carton | ✅ `WebP` | ✅ `WebP` | — | — |
| cartons | `counterDisplay` | Counter display box | ✅ `WebP` | ✅ `WebP` | — | — |
| cartons | `gableBox` | Gable box | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | — |
| cartons | `flappedBox` | Box with flaps | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | — |
| cartons | `sleeve` | Sleeve | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | — |
| cartons | `mailer` | Mailer box | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | — |
| cartons | `pillow` | Pillow pack | ✅ `WebP` | — | — | — |
| flat | `envelope` | Envelope | ✅ `WebP` | — | — | — |
| flat | `folder` | Presentation folder | ✅ `WebP` | — | — | — |
| flat | `cardHolder` | Gift-card holder | ✅ `WebP` | — | — | — |
| flat | `flatCard` | Flat card or tag | ✅ `WebP` | — | — | — |
| more | `stand` | Stand | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` |
| more | `diceTower` | Dice tower | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` |
| more | `gridInsert` | Grid insert | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` |
| more | `insert` | Insert | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | — |
| boxes | `frontOpen` | Open-front box | — | — | ✅ `WebP` | ✅ `WebP` |
| boxes | `penHolder` | Pen holder | — | — | ✅ `WebP` | ✅ `WebP` |
| boxes | `scoopTray` | Scoop tray | — | — | ✅ `WebP` | ✅ `WebP` |
| boxes | `slideBox` | Sliding-lid box | — | — | ✅ `WebP` | ✅ `WebP` |
| more | `laptopStand` | Laptop stand | — | — | ✅ `WebP` | ✅ `WebP` |
| more | `shelf` | Shelf | — | — | ✅ `WebP` | ✅ `WebP` |
| more | `bottleRack` | Bottle rack | — | — | ✅ `WebP` | ✅ `WebP` |
| more | `deskSign` | Desk sign | — | — | ✅ `WebP` | ✅ `WebP` |
| more | `slantedShelf` | Slanted shelf | — | — | ✅ `WebP` | ✅ `WebP` |
| more | `bookend` | Half box | — | — | ✅ `WebP` | ✅ `WebP` |
| boxes | `organiser` | Organiser | — | — | — | ✅ `WebP` |
| boxes | `rollTop` | Roll-top box | — | — | — | ✅ `WebP` |
| boxes | `flexDoor` | Flex-door box | — | — | — | ✅ `WebP` |
| boxes | `stackBin` | Stacking bin | — | — | — | ✅ `WebP` |
| boxes | `sieveStack` | Sieve stack | — | — | — | ✅ `WebP` |
| boxes | `chamferBox` | Chamfered box | — | — | — | ✅ `WebP` |
| boxes | `coffinBox` | Coffin box | — | — | — | ✅ `WebP` |
| boxes | `tetrominoBox` | Tetromino box | — | — | — | ✅ `WebP` |
| boxes | `starBox` | Star box | — | — | — | ✅ `WebP` |
| boxes | `uBox` | U box | — | — | — | ✅ `WebP` |
| boxes | `roundPolyBox` | Rounded polygon box | — | — | — | ✅ `WebP` |
| boxes | `roundTrapBox` | Rounded trapezoid box | — | — | — | ✅ `WebP` |
| boxes | `heartBox` | Heart box | — | — | — | ✅ `WebP` |
| boxes | `scoopOrganiser` | Scoop organiser | — | — | — | ✅ `WebP` |
| boxes | `console` | Console | — | — | — | ✅ `WebP` |
| boxes | `dispenser` | Dispenser | — | — | — | ✅ `WebP` |
| boxes | `gridfinityBase` | Gridfinity base | — | — | — | ✅ `WebP` |
| boxes | `caddy` | Cutlery caddy | — | — | — | ✅ `WebP` |
| boxes | `diceBox` | Dice box | — | — | — | ✅ `WebP` |
| boxes | `chest` | Chest | — | — | — | ✅ `WebP` |
| boxes | `hopper` | Hopper | — | — | — | ✅ `WebP` |
| boxes | `showcase` | Showcase | — | — | ✅ `WebP` | ✅ `WebP` |
| boxes | `louvreBox` | Louvred box | — | — | — | ✅ `WebP` |
| more | `birdHouse` | Bird house | — | — | — | ✅ `WebP` |
| more | `binRack` | Bin rack | — | — | — | ✅ `WebP` |
| more | `wallRack` | Wall rack | — | — | — | ✅ `WebP` |
| more | `frame` | Frame | — | — | — | ✅ `WebP` |
| more | `spool` | Spool | — | — | — | ✅ `WebP` |
| more | `castle` | Castle tower | — | — | — | ✅ `WebP` |
| more | `recordRack` | Record rack | — | — | — | ✅ `WebP` |
| more | `motorBracket` | Motor bracket | — | — | — | ✅ `WebP` |
| more | `honeycombRack` | Honeycomb rack | — | — | — | ✅ `WebP` |
| more | `pegboard` | Pegboard | — | — | — | ✅ `WebP` |
| more | `gearbox` | Gearbox | — | — | — | ✅ `WebP` |
| more | `gameBoard` | Game board | — | — | — | ✅ `WebP` |
| more | `toolHolder` | Tool holder | — | — | — | ✅ `WebP` |
| more | `wallHooks` | Hooks | — | — | — | ✅ `WebP` |
| more | `rollHolder` | Roll holder | — | — | — | ✅ `WebP` |
| more | `wallSteps` | Wall steps | — | — | — | ✅ `WebP` |
| more | `canDispenser` | Can dispenser | — | — | — | ✅ `WebP` |
| more | `bookCover` | Book cover | — | — | — | ✅ `WebP` |
| more | `clockFace` | Clock face | — | — | — | ✅ `WebP` |

## 2. Guided Gallery (Tier 1 · WebP)

| Guided ID | Name | card-0.5 | corr-1.6 | corr-4 | ply-3 |
|---|---|---|---|---|---|
| `box` | Box | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` |
| `box-lid` | Box with a lid | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` |
| `round-box` | Round box | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` |
| `carton` | Carton | ✅ `WebP` | ✅ `WebP` | — | — |
| `pyramid` | Pyramid | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` |
| `diamond` | Diamond | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` |

## 3. Missions (Tier 1 · WebP)

| Mission ID | Name | card-0.5 | corr-1.6 | corr-4 | ply-3 |
|---|---|---|---|---|---|
| `pencil-box` | Pencil box | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` |
| `dice-tray` | Dice tray | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` |
| `card-stand` | Card stand | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` |
| `game-organiser` | Game organiser | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` | ✅ `WebP` |
| `escape-box` | Escape box | — | — | — | ✅ `WebP` |
| `wall-tray` | Wall tray | — | — | — | ✅ `WebP` |
| `card-box` | Card box | — | — | — | ✅ `WebP` |
| `display-case` | Display case | — | — | — | ✅ `WebP` |
| `traffic-light` | Traffic light | — | — | — | ✅ `WebP` |
| `sbc-rack` | Computer board rack | — | — | — | ✅ `WebP` |
| `game-insert` | Game box insert | — | — | — | ✅ `WebP` |
| `electronics-box` | Electronics box | — | — | — | ✅ `WebP` |
| `rack-box` | 19-inch rack box | — | — | — | ✅ `WebP` |
| `euro-skiff` | Eurorack case | — | — | — | ✅ `WebP` |
| `led-matrix` | LED matrix box | — | — | — | ✅ `WebP` |
| `segment-clock` | Seven-segment clock | — | — | — | ✅ `WebP` |

## 4. Sub-Variants (Tier 2 · SVG)

| Card ID | Variant ID | Name | card-0.5 | corr-1.6 | corr-4 | ply-3 |
|---|---|---|---|---|---|---|
| `openBox` | `tray` | a tray | ✅ `SVG` | ✅ `SVG` | ✅ `SVG` | ✅ `SVG` |
| `openBox` | `lockTray` | Four-corner locking tray | ✅ `SVG` | — | — | — |
| `openBox` | `rolledTray` | Rolled-end tray | ✅ `SVG` | ✅ `SVG` | ✅ `SVG` | — |
| `liddedBox` | `hexLid` | Hexagon box + lid | ✅ `SVG` | ✅ `SVG` | ✅ `SVG` | ✅ `SVG` |
| `liddedBox` | `rolledTwoPiece` | Rolled two-piece box | ✅ `SVG` | ✅ `SVG` | ✅ `SVG` | — |
| `hingedBox` | `hexBox` | Hexagon box | ✅ `SVG` | — | — | — |
| `drawerBox` | `rolledDrawer` | Rolled drawer box | ✅ `SVG` | ✅ `SVG` | — | — |
| `folderBox` | `folderBoxFront` | Folder box, lid on the front | ✅ `SVG` | ✅ `SVG` | ✅ `SVG` | — |
| `tuckCarton` | `carton` | a carton | ✅ `SVG` | ✅ `SVG` | ✅ `SVG` | — |
| `tuckCarton` | `rte` | Reverse tuck end | ✅ `SVG` | ✅ `SVG` | — | — |
| `tuckCarton` | `ste` | Straight tuck end | ✅ `SVG` | ✅ `SVG` | — | — |
| `tuckCarton` | `autoBottom` | Auto-bottom (crash-lock) | ✅ `SVG` | ✅ `SVG` | — | — |
| `tuckCarton` | `rteHanger` | Hanging reverse tuck end | ✅ `SVG` | ✅ `SVG` | — | — |
| `tuckCarton` | `steHanger` | Hanging straight tuck end | ✅ `SVG` | ✅ `SVG` | — | — |
| `tuckCarton` | `snapHanger` | Hanging snap-lock carton | ✅ `SVG` | ✅ `SVG` | — | — |
| `flappedBox` | `openSnap` | Open top, snap-lock bottom | ✅ `SVG` | ✅ `SVG` | — | — |
| `flappedBox` | `openTuck` | Open top, tuck bottom | ✅ `SVG` | ✅ `SVG` | — | — |
| `sleeve` | `sleeve` | a sleeve | ✅ `SVG` | ✅ `SVG` | ✅ `SVG` | — |
| `mailer` | `rollEnd` | Roll-end mailer | ✅ `SVG` | ✅ `SVG` | ✅ `SVG` | — |
| `mailer` | `rollTuck` | Inner-tuck mailer | ✅ `SVG` | ✅ `SVG` | ✅ `SVG` | — |
| `mailer` | `rollLock` | Front-lock mailer | ✅ `SVG` | ✅ `SVG` | ✅ `SVG` | — |
| `mailer` | `rollTear` | Tear-strip mailer | ✅ `SVG` | ✅ `SVG` | ✅ `SVG` | — |
| `envelope` | `envelope` | an envelope | ✅ `SVG` | — | — | — |
| `envelope` | `pocketEnvelope` | Pocket envelope | ✅ `SVG` | — | — | — |
| `flatCard` | `headerCard` | Header card | ✅ `SVG` | — | — | — |
| `stand` | `phoneStand` | Phone stand | ✅ `SVG` | ✅ `SVG` | ✅ `SVG` | ✅ `SVG` |
| `insert` | `insert` | an insert | ✅ `SVG` | ✅ `SVG` | ✅ `SVG` | — |
| `insert` | `zProfile` | Z profile | ✅ `SVG` | ✅ `SVG` | ✅ `SVG` | — |
| `insert` | `angleGuard` | Angle guard | ✅ `SVG` | ✅ `SVG` | ✅ `SVG` | — |
| `insert` | `accordionPad` | Accordion pad | ✅ `SVG` | ✅ `SVG` | ✅ `SVG` | — |
| `insert` | `insertPlatform` | Insert platform | ✅ `SVG` | ✅ `SVG` | ✅ `SVG` | — |
| `tuckCarton` | `tuckRsc` | Tuck top, slotted bottom | — | ✅ `SVG` | — | — |
| `flappedBox` | `rsc` | Shipping box (RSC) | — | ✅ `SVG` | — | — |
| `flappedBox` | `osc` | Overlap shipping box (OSC) | — | ✅ `SVG` | ✅ `SVG` | — |
| `flappedBox` | `hsc` | Open-top shipping box (HSC) | — | ✅ `SVG` | ✅ `SVG` | — |
| `flappedBox` | `crashRsc` | Shipping box with a crash-lock bottom | — | ✅ `SVG` | ✅ `SVG` | — |
| `flappedBox` | `fol` | Full-overlap box (FOL) | — | ✅ `SVG` | ✅ `SVG` | — |
| `flappedBox` | `rscSnap` | Slotted top, snap-lock bottom | — | ✅ `SVG` | — | — |
| `bookend` | `wallShelf` | Wall shelf | — | — | ✅ `SVG` | ✅ `SVG` |
| `bookend` | `clampSquare` | Clamping square | — | — | ✅ `SVG` | ✅ `SVG` |
| `bookend` | `sturdyBookend` | Bookend with one side | — | — | ✅ `SVG` | ✅ `SVG` |
| `openBox` | `crate` | Crate | — | — | — | ✅ `SVG` |
| `frontOpen` | `stackNotes` | Stacking notes box | — | — | — | ✅ `SVG` |
| `scoopTray` | `scoopBoth` | Scoop at both ends | — | — | — | ✅ `SVG` |
| `slideBox` | `compartmentBox` | Compartment box | — | — | — | ✅ `SVG` |
| `liddedBox` | `twoPiece` | Two-piece box | — | — | — | ✅ `SVG` |
| `liddedBox` | `closedBox` | Closed box | — | — | — | ✅ `SVG` |
| `liddedBox` | `plugLid` | Plug-lid box | — | — | — | ✅ `SVG` |
| `liddedBox` | `brimLid` | Brim-lid box | — | — | — | ✅ `SVG` |
| `hingedBox` | `pinHinge` | Pin-hinge box | — | — | — | ✅ `SVG` |
| `hingedBox` | `chestHinge` | Integrated-hinge box | — | — | — | ✅ `SVG` |
| `magazineFile` | `unevenFile` | Uneven file | — | — | — | ✅ `SVG` |
| `rollTop` | `rollTopTwo` | Roll-top, two corners | — | — | — | ✅ `SVG` |
| `rollTop` | `breadBox` | Bread box | — | — | — | ✅ `SVG` |
| `flexDoor` | `flexBox` | Flex box, one door | — | — | — | ✅ `SVG` |
| `console` | `wedge` | Wedge | — | — | — | ✅ `SVG` |
| `stand` | `flyerStand` | a flyer stand | — | — | — | ✅ `SVG` |
| `shelf` | `rack` | Rack | — | — | — | ✅ `SVG` |
| `shelf` | `stackRack` | Stacking rack | — | — | — | ✅ `SVG` |
| `bottleRack` | `bottleStack` | a bottle stack | — | — | — | ✅ `SVG` |
| `bottleRack` | `jarRack` | a jar rack | — | — | — | ✅ `SVG` |
| `frame` | `plaque` | Plaque | — | — | — | ✅ `SVG` |
| `frame` | `shadowBox` | Shadow box | — | — | — | ✅ `SVG` |
| `pegboard` | `pegboardStand` | Standing pegboard | — | — | — | ✅ `SVG` |
| `toolHolder` | `toolHoles` | Tool holder with holes | — | — | — | ✅ `SVG` |
| `toolHolder` | `wrenchHolder` | Wrench holder | — | — | — | ✅ `SVG` |
| `toolHolder` | `pliersHolder` | a pliers holder | — | — | — | ✅ `SVG` |
| `wallHooks` | `keyBoard` | Key board | — | — | — | ✅ `SVG` |
| `wallHooks` | `pinRow` | a pin row | — | — | — | ✅ `SVG` |
| `wallSteps` | `drillStand` | a drill stand | — | — | — | ✅ `SVG` |
| `wallSteps` | `wallDrillBox` | Wall drill box | — | — | — | ✅ `SVG` |
