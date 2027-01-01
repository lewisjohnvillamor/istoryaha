# Istoryaha

*Bisaya for "tell it".*

Ask about someone you never got to know, and hear the answer from the people who
loved them, in their own voices.

Other apps ask the old to talk. Istoryaha lets the young ask.

![Screens on a phone](docs/screens.png)

*Test run: the words shown here come from a stand-in, not from Gemini.*

![The same on a laptop](docs/screens-wide.png)

## How it works

1. Someone asks a question. A dark window appears.
2. Gemini looks through what was already told. If somebody has answered this
   before, you hear that recording straight away.
3. If not, Gemini suggests who in the family may know, and says why.
4. That person gets a link. No account, one large button, and the question in
   their own language. "I don't know" is a fine answer too.
5. Gemini listens, writes the story down, and asks a follow-up.
6. The window lights up, and the one who asked hears the real recording.
7. When two people remember the same thing, their recordings are joined. New
   questions grow out of what was said.

The whole app speaks English, Tagalog, Bisaya, Chinese, Hindi, Spanish and French.
Each person who answers sees their own language, and can tell stories in others
too. Stories are translated into the language the page was started in.

Several people can answer the same question. Istoryaha never imitates a voice and
never speaks for the person remembered.

## Run it

Needs Node 22 or newer.

    npm install
    cp .env.example .env      # add your Gemini API key
    npm run check:gemini      # real calls, to see that the key and model work
    npm run dev               # http://localhost:5173

Without a key you can still ask, record and listen. Nothing is made up in
Gemini's place. Phones only allow the microphone on `https` addresses.

Tests: `npm test`. The whole visit, on a phone and a laptop, with a pretend microphone:
`npm run build && npx tsx tests/phone.mjs` (needs Playwright).

## Where Gemini is used

All of it is in `server/gemini.ts`, through the Interactions API.

| Moment | What Gemini does |
| --- | --- |
| A question is asked | Finds recordings that already answer it, or chooses who may know |
| A link is made | Words the question for that person, in their language |
| A recording arrives | Writes it down, translates it, titles it, and picks a follow-up |
| Afterwards | Finds others who remember the same thing, and suggests what to ask next |

Every quote Gemini picks is checked by plain code to be in the recording's text.
If it is not, it is dropped. If Gemini fails, the recording is already saved, and
the writing down is tried again later.

## Put it online

    gcloud auth login
    ./scripts/deploy.sh YOUR_PROJECT_ID

This uses Google Cloud Run, a private Cloud Storage bucket for the recordings, and
Secret Manager for the Gemini key. The project needs billing turned on.

It runs as one instance on purpose, because changes are put in order in memory.
Avoid deploying while somebody is recording: for a moment two instances may
overlap, and the last one to save wins.

## Privacy

- There are no accounts. Links are the keys, and they cannot be guessed.
- The family link opens one person's page: ask, hear and save a copy of everything.
- An answer link opens one question for one person. Only it can delete what they
  said. Once they answer, the family can no longer see that link.
- Only the browser that started a page can delete all of it.
- Recordings go to Google's Gemini API. On its free tier Google may use them to
  improve its products. Use a paid key for real families.
- Whoever runs the server can read its files and logs, and logs contain links.

## Status

Tested: the server, and the whole visit in a simulated phone and laptop with a
stand-in for Gemini.
Live on Cloud Run, and tested there with real Gemini and computer voices.
Not tested yet: real phones and real voices. The translations were written with AI
and still need to be read by people who speak each language.
Not done yet: live conversation (Gemini Live).

## Code

| Folder | |
| --- | --- |
| `docs/ICP.md` | Who this is for, and what that means for the design |
| `docs/DESIGN.md`, `src/tokens.css` | Design rules, and every colour and size |
| `shared/words` | Every sentence in the app, one file per language |
| `docs/design` | The design gallery the screens follow |
| `docs/ART.md`, `docs/art` | The paintings, and the prompts they were made with |
| `src` | The screens (React), for phones first |
| `server` | Links, recordings, Gemini (Hono) |
| `shared` | Types used by both |
| `tests` | Server tests and the whole visit |

## Disclosures

- Built from scratch for the Gemini New Year Virtual Hackathon. The idea grew from
  an earlier private prototype by the same author; no code or art was reused.
- Code written with help from Claude as a coding assistant. All AI features in the
  app run on the Gemini API.
- Paintings, logo, loader and design mockups made with ChatGPT; the paintings were then
  cropped and recoloured by `scripts/art.py`. They show no real place.
- Open source used: React, Hono, Vite, tsx, Google Gen AI SDK, fflate, Lucide
  icons, and the fonts Newsreader and Atkinson Hyperlegible Next.

By Lewis John Villamor.
