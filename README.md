# Istoryaha

*Bisaya for "tell it".*

Ask about someone you never got to know, and hear the answer from the people who
loved them, in their own voices.

Other apps ask the old to talk. Istoryaha lets the young ask.

![Screens on a phone](docs/screens.png)

*Test run: the words shown here come from a stand-in, not from Gemini.*

## How it works

1. Someone asks a question. A dark window appears.
2. Gemini suggests who in the family may know, and says why.
3. That person gets a link. No account, one large button, and the question in
   their own language.
4. Gemini listens, writes the story down, and asks one good follow-up.
5. The window lights up, and the one who asked hears the real recording.

Istoryaha never imitates a voice and never speaks for the person remembered.

## Run it

Needs Node 22 or newer.

    npm install
    cp .env.example .env      # add your Gemini API key
    npm run check:gemini      # real calls, to see that the key and model work
    npm run dev               # http://localhost:5173

Without a key you can still ask, record and listen. Nothing is made up in
Gemini's place. Phones only allow the microphone on `https` addresses.

Tests: `npm test`. The whole visit at phone size, with a pretend microphone:
`npm run build && npx tsx tests/phone.mjs` (needs Playwright).

## Where Gemini is used

All of it is in `server/gemini.ts`, through the Interactions API.

| Moment | What Gemini does |
| --- | --- |
| A question is asked | Chooses who may know, from how they are connected and what they have told |
| A link is made | Words the question for that person, in their language |
| A recording arrives | Writes it down, translates it, titles it, and picks a follow-up |

If Gemini fails, the recording is already saved.

## Status

Early. Done: the whole path above, for one recording at a time.
Not done yet: live conversation (Gemini Live), linking memories that match, cloud
storage, hosting, limits on use, and testing with real Gemini calls and phones.

## Code

| Folder | |
| --- | --- |
| `docs/ICP.md` | Who this is for, and what that means for the design |
| `docs/DESIGN.md`, `src/tokens.css` | Design rules, and every colour and size |
| `docs/ART.md`, `src/art` | Prompts for the artwork, and where it goes |
| `src` | The phone screens (React) |
| `server` | Links, recordings, Gemini (Hono) |
| `shared` | Types used by both |
| `tests` | Server tests and the phone visit |

## Disclosures

- Built from scratch for the Gemini New Year Virtual Hackathon. The idea grew from
  an earlier private prototype by the same author; no code or art was reused.
- Code written with help from Claude as a coding assistant. All AI features in the
  app run on the Gemini API.
- Open source used: React, Hono, Vite, tsx, Google Gen AI SDK, and the font
  Atkinson Hyperlegible Next.

By Lewis John Villamor.
