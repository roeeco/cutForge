# Lean levels: one toolbar per level (path D)

Written 2026-12-08 from the owner's review of the one-frame work (`ONE_FRAME_PLAN.md` U1–U11, merged 6 December).

## The problem
U6 gave every level the same top bar and three steps, and added a labelled add bar under the 3D view **beside** the
rails, which stayed as they were. In Quick build a divider could then be added from the rail, the add bar, the board
card's *Add a divider*, the *+ divider* on the base and the *Spaces* list; a window, text or wall three ways each. The
Details step changed nothing on the stage: it only swapped the add bar's buttons.

The owner compared five ways out (a page of mockups, A to E) and chose **D: split by level**.

## The decisions (the owner, 8 December 2026)
1. **Guided and Quick build have the bottom bar only; Workshop has its rail only.** Guided → Quick build keeps the same
   bar in the same place; Workshop is a deliberate step to the dense expert rail.
2. **The steps are *Build · Details · Cut*** (*בנייה · פרטים · חיתוך*) in Guided and Quick build. The owner first took
   *Shapes* for step 2, then chose *Details* back; *Laser* for step 3 was turned down as meaningless.
3. **Workshop has *Build · Cut*** on a board design: its rail holds every tool. A shapes design keeps its three steps
   (Details is its made model) and its workbench bar (the two ways to make it live there).
4. **Quick build's Details is shapes on faces that cut out or engrave**, the bridge between Guided's things (a name, a
   sticker, a window) and Workshop's shape × operation: *Rectangle · Rounded · Circle · Text · Sticker*, and one switch,
   *Cut out · Engrave* (*What the shape does*). Shapes start on Cut out, text and stickers on Engrave; each remembers its
   own. Workshop's Shapes tool has *Details* as its tooltip, so the word carries over.
5. **Details hides the grow arrows** (and the edge's question): it works on faces, not edges.
6. **The board card keeps only what no toolbar has:** *Open this side* and *Sketch on this face*. Cut a window, Add text
   and Add a divider left it (this undoes part of the Workshop brief's milestone 3 action row).
7. **No line under the stage while nothing is at work**; a tool's line, and the next gesture, stay.

## Built (8 December 2026)
- `src/ui/StepAddBar.tsx`: Build is *Box · Board · Wall · Divider · Lid*; Details the shapes and the switch. Workshop
  shows it only on a shapes design's workbench. The face-on view of a board shows Details' shapes in Quick build.
- `src/easy/QuickRail.tsx`: no rail; the action cards stay at the stage's corner (Board's card: *Flat · Standing*; the
  sticker's grid). A key brings its tool's step (B, P, W, D → Build; H, T → Details); P again stands the board.
- `src/ui/StepTabs.tsx`, `src/easy/mode.ts`: Workshop's two tabs; a level change to Workshop leaves Details for Build.
- Text and stickers take the switch in Quick build (`placeText`, `placeSticker`); a cut-through text is the stencil
  the export check already flags with its Fix.

## Flaps open in pairs (asked by the owner on 8 December, built)
- When a box's top flaps open (past *Closed* on the fold slider), two opposite flaps go first, then the other two;
  going together (*Show how it goes together*) runs it backwards, so the under pair shuts first. The pair that opens
  first is the one folded last, on top: a sealed carton's front and back over its sides (`pairCloseProgress` in
  `src/views/foldPhase.ts`, `stageFlapT` in `src/views/pose.ts`). A lid's lip and dust flaps keep their order (the lid
  first).

## A picture dropped on a face in 3D (asked by the owner on 8 December, built)
- Dragging an image file over the 3D stage lights the face under the pointer (`dropFace`, `DropGlow` in
  `src/views/prints3d.tsx`); dropping it prints the picture on that face (the sheet's face that is that side of the
  board), kept to that board: `Print.only` cuts it to the board's own outline in the plan (`prints2d.tsx`), in 3D (drawn
  on its board alone) and in the SVG and PNG (`SheetPrint.within`, a second clip). *Only on this board* on its card
  turns it off; *Cover whole piece* does too. *Adjust face-on* opens the board face-on with its frame.
- A drop on the face-on view keeps the picture to that board; a drop on the model lying flat (the 3D net) lands over its
  piece, as the cut plan's drop does. The cut plan takes a dropped picture at every level now (Guided too).
