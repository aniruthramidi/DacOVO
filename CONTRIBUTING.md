# Contributing to Dacovo

Thanks for helping build Dacovo — every parcel, tracked. 📦

Dacovo is a proprietary project (see [LICENSE](LICENSE)). Contributions are
welcome by pull request; by submitting one you agree your contribution is
included in Dacovo under the same licence, and you will be credited (see
"Credit" below). Please don't copy or redistribute the code elsewhere.

New here? Start with [docs/GOOD_FIRST_ISSUES.md](docs/GOOD_FIRST_ISSUES.md)
and the [roadmap](docs/ROADMAP.md). Questions: [Discord](https://discord.gg/AHTXnRV5Xb).

## Setup

You need Node.js (LTS) and, for backend work, Python 3.9 or newer.
Backend code must stay **Python 3.9-compatible** (use `Optional[X]`,
not `X | None`).

```bash
git clone https://github.com/aniruthramidi/DacOVO.git
cd DacOVO
npm install --legacy-peer-deps
npx expo start -c        # scan the QR code with Expo Go, or press w for web
```

Backend (optional — the app uses the live backend by default):

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
uvicorn app.main:app --reload
```

## Picking work

- Comment on the issue before starting, so two people don't build the same thing.
- **Ask before big features.** Open an issue or ask on Discord first and wait
  for a yes. Small fixes, tests, docs and good-first tasks don't need approval.
- One issue = one pull request. Keep changes small and focused.
- No clutter, no demo/random content. Gmail import must always ask before
  adding parcels. Match the category structure in [docs/ROADMAP.md](docs/ROADMAP.md).

## Branch and pull request

```bash
git checkout -b fix/short-description     # or feat/…, docs/…, test/…
# make your change, then check it (below)
git commit -m "Short, clear summary"
git push origin fix/short-description
```

Then open a pull request against `main`, fill in the template, and link the
issue (`Closes #123`). A maintainer reviews, may request changes, and merges.
Please reply to review comments instead of opening a new PR.

## Checks before you push

```bash
npm test
npm run test:smoke
npx tsc --noEmit
npx expo lint
npm run check:secrets
cd backend && python -m pytest    # if you touched backend/
```

All must pass. GitHub Actions (`.github/workflows/test.yml`) runs
`npm test`, `npm run test:smoke` and `npm run check:secrets` on every
push to `main` and every pull request; typecheck and lint are still
local checks. If you changed UI, attach a screenshot or short recording
(light and dark if relevant) to the PR.

## Code style

- TypeScript, functional React components, existing patterns in `src/`.
  Screens live in `src/app/` (Expo Router), shared logic in `src/lib/`.
- Python: match `backend/app/` style, type hints, Python 3.9-compatible.
- Match the file you're editing: naming, spacing, comment level.
- No new dependency without asking in the issue first.
- User-facing text: short, plain English. No provider/backend jargon in UI.

## Never commit secrets

No API keys, tokens, passwords, client secrets, database URLs, `.env` files,
or personal data (tracking IDs, emails, addresses) — in code, tests, or
screenshots. Use `backend/.env.example` as the template and keep real values
only in your local `.env` / Vercel environment variables.
`npm run check:secrets` must pass. If you accidentally expose a secret,
tell a maintainer immediately so it can be rotated.

## Credit

Contributors are credited in the release notes / CHANGELOG for the version
their change ships in, and in GitHub's contributor list. Use the name or
handle you want credited in your PR description.

## Code of conduct

Be kind and constructive — see [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
