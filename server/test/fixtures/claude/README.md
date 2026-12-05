# Recorded-style Claude answers

Each `.json` file is one pretend answer from the Claude API (`what`), the picture it is "about"
(`image`, relative to the repo root), the whole API response (`response`, same shape as a real
`POST /v1/messages` answer, including `usage`) and what Ledgerly must show (`expect`) or the error
it must give.

They are **written by hand in the real response shape, not captured from the live API**: no API
key was available when they were made. `test/claudeReplay.test.js` replays every file in this
folder through the real picture preparation, validator and normaliser.

To add a real one, run `npm run try:ai -- --save-dir <folder>` with your own key: it writes files
in this same format (with `expect` filled in from the sample invoices' known amounts). Copy any
you want to keep here and they are replayed in CI from then on.
