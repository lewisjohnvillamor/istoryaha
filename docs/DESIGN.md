# Design rules

Colours and sizes live in `src/tokens.css`. Nothing else may contain a raw colour.

## Who we design for first

The Teller, about 50 to 80, who tapped a link in a chat. If it works for them, it
works for everyone.

## Rules

1. **One main action per screen**, always at the bottom, always the same colour.
2. **Say it in as few words as possible.** If a screen still works without a
   sentence, remove the sentence. Two things are never cut: what happens to the
   recording, and how to delete it.
3. **Nothing smaller than 18 px.** Text is 20, questions 24, titles 34. Sizes are
   in `rem`, so they grow with the browser's own text size.
4. **Main buttons are 64 px high** or more; nothing you tap is under 48.
5. **Icons never stand alone**, except play, pause and close.

## Glass, with restraint

Glass is only for what floats: the bottom bar, the name over the picture, and
panels. Questions, answers and fields sit on solid white. Never put glass on
glass. People who ask their phone for less transparency get solid surfaces.

## Wide screens

Phone first. From 56 rem, the picture stays on the left and the page scrolls on
the right; panels come in from the right. The Teller's page stays one simple
column on every screen.

## Colour

| Colour | Only means |
| --- | --- |
| Deep teal | You can press this |
| Warm yellow | This has been answered |
| Red | Recording now, or delete |

## Type

Atkinson Hyperlegible Next, in regular and bold. It was made with the Braille
Institute for people with low vision, so that letters such as I, l and 1 are hard
to confuse.

## Pictures

See `ART.md`. No drawings made in code, no emoji, no sparkles, no "magic" effects.
