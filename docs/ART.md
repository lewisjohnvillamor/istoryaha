# Artwork: what to make, and the prompts

The paintings were made with ChatGPT from the prompts below, and are kept in
`docs/art`. `python3 scripts/art.py` turns them into the small pictures the app
uses, the phone icon, and the preview that chat apps show under a link. It also
lights the windows: a lamp alone could not be seen at the size of a thumb.

`cottage.png` (on the answering pages), the logo and the loader come from
`docs/design`.

To change a picture, replace the `.png` in `docs/art` and run the script again. If
a house changes, its crop in the script has to change too.

## Before you start

- **A real photo beats everything here.** One of the actual house, street or shore
  would make the best `scene`. Nobody can mistake it for AI.
- Check that the tool's licence lets you use the pictures in a contest, and name
  the tool in the submission.
- Make `scene` first. Then give it to the tool as the **style reference** for all
  the others, so that they look painted by one hand.

## Paste this at the start of every prompt

> Small gouache painting on rough cotton paper, photographed flat in daylight.
> Painted by one person in an afternoon: opaque matte paint, visible flat-brush
> strokes, slightly uneven edges, a little bare paper showing, and a few places
> where the colour went over the line. Simple shapes, few details. Limited
> palette: chalky sea blue, grey green, deep teal, warm white, and one warm
> yellow used only for lamplight. Quiet, ordinary, lived in.

## And this at the end, or in the negative box

> No people, no text, no signature, no frame. Not glossy, not 3D, not anime, not
> vector, not a children's book cartoon. No glow effects, no lens flare, no
> sparkles, no dramatic sunset, no purple or orange sky, no perfect symmetry, no
> extra fine detail.

## The pictures

### 1. `scene` (square, 1200 px or larger)

> A small hillside neighbourhood above a calm sea, early evening, seen from a
> little way off. Six or seven modest wooden houses with tin roofs at different
> heights, grouped in the middle of the picture, washing on a line, a leaning
> fence, a path worn into the grass, one big leafy tree. Overcast, soft, even
> light. All windows are dark except one, near the centre. The top quarter is
> empty pale sky. The bottom quarter is plain grass with nothing important in it.

Phones cut off the top and bottom, and laptops cut off the sides, so everything
that matters is in the middle. The name sits over the lower left.

### 2 to 4. Dark houses (600 × 600 each)

Each ends with: *"One house, seen from the front, filling most of a square. The
window is large, in the middle, and dark. Plain pale background."*

- `house-1-dark`
  > A low wooden house on short posts, tin roof with one patched sheet, a sliding
  > window with small glass panes, a broom leaning by the door.
- `house-2-dark`
  > A narrow two-storey house, painted long ago in grey green and now faded, a
  > wooden shutter propped open with a stick, three plants in old cooking-oil tins.
- `house-3-dark`
  > A small concrete house with a corner shop window and an awning, a bench in
  > front, one sandal left on the step.

### 5 to 7. The same houses, lit (600 × 600 each)

Do **not** write a new prompt. Upload the dark picture and ask for an edit:

> Keep this painting exactly the same: same house, same brush strokes, same paper,
> same framing. Change only the window. A lamp is now on inside, painted in flat
> warm yellow, with a little of the same yellow on the window sill. Nothing else
> changes and nothing glows.

Save them as `house-1-lit`, `house-2-lit` and `house-3-lit`.

## Does it look AI-made? Check before using

- [ ] Houses differ from each other in size, angle and wear
- [ ] Lines wobble a little; windows are not perfectly even
- [ ] No melted details: count the posts, panes and steps
- [ ] Nothing shines, glows or sparkles
- [ ] Still easy to read at thumb size (shrink it to 72 px and look)
- [ ] Each lit house matches its dark one when you switch between them

If one fails, ask for *less*: fewer objects, fewer colours, bigger brush.
