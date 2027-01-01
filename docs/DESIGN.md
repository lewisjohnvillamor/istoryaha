# Design rules

Colours and sizes live in `src/tokens.css`. Nothing else may contain a raw colour.

## Who we design for first

The Teller, about 50 to 80, who tapped a link in a chat. If it works for them, it
works for everyone.

## Where the look comes from

The screens follow the gallery in `docs/design/platforms`: warm paper, a storybook
serif, and painted houses whose windows light up. The web app uses the iPhone
layout on every phone and the desktop layout from 56 rem.

It differs from the gallery where the Teller needs it to:

- Nothing is smaller than 18 px. The gallery goes down to 13.
- The bars beside a voice are measured from that recording, not drawn.
- Rows only have an arrow if something opens.
- "Close" instead of "Cancel", because nothing is lost.

## Rules

1. **One main action per screen**, always the same dark green.
2. **Say it in as few words as possible.** If a screen still works without a
   sentence, remove the sentence. Two things are never cut: what happens to the
   recording, and how to delete it.
3. **Nothing smaller than 18 px.** Sizes are in `rem`, so they grow with the
   browser's own text size.
4. **Main buttons are 58 px high** or more; nothing you tap is under 48.
5. **Icons never stand alone**, except play and pause.
6. **The phone's back button closes what is open.** It never leaves by surprise.

## Glass, with restraint

Only the bar at the bottom of a phone is glass, because the page slides under it.
Everything else is paper. People who ask for less transparency get a solid bar.

## Colour

| Colour | Only means |
| --- | --- |
| Dark green | You can press this. The pale green is the second choice |
| Yellow | A lit window: this has been answered |
| Red | Recording now, or delete |

## Type

Newsreader for titles and questions. Atkinson Hyperlegible Next for everything
else: it was made with the Braille Institute for people with low vision, so that
letters such as I, l and 1 are hard to confuse.

## Pictures

See `ART.md`. No emoji, no sparkles, no "magic" effects.
