# Illustrations

This is the standard for an item's illustration. An item's drawing is one SVG file, `data/products/<id>/illustration.svg`. Its first item is drawn by its own script (`scripts/illustrations/xlab_rs7.py`). Every other drawing is drawn by hand or with any vector editor, follows this document, and passes `scripts/illustrations/check_illustration.py`. The rules in this file are the rules that checker enforces, and where a rule is a judgement, it says so.

## What the drawing shows

One flat, exploded view of the object. The reader sees the object whole, then pulls it apart: each part moves outward by its explode offset, and a label points at its node's hotspot. Each part of the drawing is one group, and each group is one part of the bundle.

## The view

- One flat view: side or three-quarter. No perspective, no shading, no gradients. The choice of view is the author's, and a reviewer judges it. The checker does not.
- The view box is `viewBox="0 0 W H"`, with the origin at 0 0. The same W and H go in the bundle's `view_box`. The first item uses 1400 by 800.
- The assembled object is centred in the view box. The exploded parts must also lie inside it. The checker reports a part that leaves the view box, at rest or exploded.

## Colour

- Use only the colour tokens in `apps/web/src/styles/tokens.css`. The checker reads that file, so the standard and the site cannot disagree. The tokens are paper, panel, ink, muted, line, accent, accent-text, accent-light and green.
- `none` is allowed for no fill and no stroke. Any other value is an error: a named colour, a colour that is not a token, a `url(...)` reference.
- Ink (`#24221e`) is for outlines. Line (`#dcd6cb`) is for filled surfaces, such as the ground. Accent (`#b64f2c`) is for the object's main structure. Muted (`#67635b`) is for fine detail.
- The first item's drawing uses `#77736b`, a grey that is not a token. The checker reports it as a warning. A new drawing uses the muted token instead.
- Opacity is a number from 0 to 1 (`fill-opacity`, `stroke-opacity`, `opacity`).

## Stroke weights

There are three weights, in view-box units:

| Weight | Width | Use |
| --- | --- | --- |
| Hairline | 0.6 | detail: spokes, cables, fine marks |
| Line | 1.2 | outlines |
| Heavy | 2.4 | the main silhouette |

A stroke wider than 2.4 is a tube or a bar, drawn at its real diameter, such as a fork leg. Any other width is an error. Set the document's units in the editor to the view box's units, so that a 0.6 stroke in the editor is 0.6 in the file.

## Structure

- The root is `<svg>` with `xmlns` and the `viewBox`. It may have `role="img"` and `aria-labelledby` pointing at a `<title>`, which must be the first child. The page does not show the title or description, and it names the figure from the bundle.
- The top-level children are `<g>` groups, and nothing else. There is at most one `<g id="ground">`, which holds the ground line and carries no `data-node-id`.
- Every other top-level group is one part: `<g id="part-<node_id>[-suffix]" data-node-id="<node_id>">`. The `node_id` is a bundle node of kind `product` or `component`. The suffix tells parts of one node apart, as in `part-wheelset-rear` and `part-wheelset-front`. Each part has its own group, and the bundle lists each with its own `group_id`.
- Every part the bundle lists has a group, and every part group is in the bundle. The group's `data-node-id` is the node the bundle gives it.
- Ids are unique in the file. Nested groups inside a part are allowed, but their ids do not start with `part-`.
- Shapes are `path`, `rect`, `circle`, `ellipse`, `line`, `polyline` and `polygon`. Each shape sets `fill`, and `fill="none"` is the way to draw an outline. Each line sets `stroke`.
- A transform (`translate`, `scale`, `rotate`, `matrix`, `skewX`, `skewY`) is allowed on a group or a shape.

## Not allowed

- Text of any kind: `text`, `tspan`, `textPath`. The page writes the labels, and a drawing with words in it is not this standard.
- Scripts and other documents: `script`, `foreignObject`, `image`, `use`, `defs`, `style`, `iframe`, and any element not listed above. Clip paths, masks, filters and patterns are not allowed either, because they need `defs`.
- Event attributes (`on...`), `style`, `class`, `href`, `xlink:href`, `xml:base`, and any `url(...)` value.
- A title or description anywhere except as the first child of the root.

The page also sanitises every drawing (`apps/web/src/features/illustration/sanitizeSvg.ts`). The standard is stricter than the sanitiser, so a drawing that passes the checker needs no sanitising to be safe.

## Hotspots and explode offsets

The checker proposes both. An author does not type them.

- **Hotspot.** A node's hotspot is the centre of its largest part, in per cent of the view box, measured from the left and from the top. Where two hotspots are closer than 3 per cent, the checker pushes them apart. A label points at its hotspot.
- **Explode.** Each part moves in the direction of its own centre, from the centre of the assembled drawing. The offset is that direction scaled by one common factor, the largest that the checker allows (never more than 1.0). The largest factor is the one that keeps every exploded part inside the view box and keeps apart every pair of parts that are apart at rest. Parts that share a centre, such as a rim and its tyre, are staggered along their common direction, so they separate when exploded.
- **Declared overlap.** Two parts may be meant to overlap when exploded, such as a chain and a cassette. A group declares the others it may overlap with `data-allow-overlap="<group id>"`, and the checker then does not report that pair. Either group of a pair may declare it.

The results are in `research/<id>/findings/illustration.json`. To move a part, move the drawing. The checker proposes new values, and the file is regenerated, so nothing is edited by hand.

## Drawing by hand

1. Set the document's size to the view box, W by H, in user units, so that one unit in the editor is one unit in the file.
2. Draw each part in its own group. Name the group in the layers panel with its id (`part-<node>[-suffix]`). Add the attribute `data-node-id` to the group, which most editors allow as a custom attribute. Otherwise add it to the exported file.
3. Use the three stroke weights only, and set the others as tubes in the real diameter. Delete any text.
4. Keep fills flat: a colour from the palette, no gradient, no pattern, no filter, no blend mode, no clip path, no mask.
5. Export as SVG 1.1. Turn off embedded images, class-based styling, editor metadata and generated ids on unnamed layers. Round numbers to two decimals. Remove empty groups. Flatten symbols and clones (`use`) before export, because `use` is not allowed.
6. Save as `data/products/<id>/illustration.svg`. Then run the checks below.

`scripts/illustrations/template.svg` is a minimal, valid drawing with a ground and three parts, `part-body` (node `body`), `part-base` (node `base`) and `part-cap` (node `cap`). Its node ids are placeholders: rename them to the nodes of your study, and the groups to match, before the first `--write`. Starting from it keeps the structure right.

## Checking

- `python3 scripts/illustrations/check_illustration.py <id>` validates the drawing against this standard and the bundle against the drawing. It reports each error and each warning, and exits 1 on an error.
- `python3 scripts/illustrations/check_illustration.py --write <id>` writes the proposed findings to `research/<id>/findings/illustration.json`. Then run `python3 scripts/merge_findings.py --product <id>`, which copies the parts and hotspots into the bundle.
- `make illustration-check ID=<id>` validates the item and compares its committed findings with the proposal, within half a unit or half a per cent. A drawing that changed without its findings fails this check.
- `make data-check` runs the comparison for every item. An item whose findings come from its own generator is validated, and its generator's `--check` compares the findings.
- Warnings do not fail a check. The warnings in use are a legacy grey colour, and an undeclared overlap when a part is exploded.

The tests for the checker and its geometry are in `packages/validator/tests/test_illustration_template.py`.

## What the checker does not judge

- Whether the drawing is accurate to the object. A person checks that against the sources, as [CATALOG.md](CATALOG.md) says for the rest of a study.
- The choice of view, and whether the drawing reads well at a phone's width. A reviewer judges both on the page.
- Stroke widths in the geometry. Boxes are the centre line of each shape, so a thick tube's box is smaller than its outline by half its width. The explode and the hotspots use these boxes.
