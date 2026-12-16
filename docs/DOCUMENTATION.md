# Ledgerly: Project Documentation

This is the one place to read about the whole project: what Ledgerly is, what it can do, how it is built, how to run it, and what is not done yet. It is written for a reader who is not a programmer. Developers get a section of their own near the end.

Last checked against the code on `main` (spec version 0.21), December 2026.

**Contents**

1. [What Ledgerly is, and why](#1-what-ledgerly-is-and-why)
2. [Who uses it: the two roles](#2-who-uses-it-the-two-roles)
3. [What it can do](#3-what-it-can-do)
4. [How the money is calculated](#4-how-the-money-is-calculated)
5. [How the app reads a picture](#5-how-the-app-reads-a-picture)
6. [How it is built](#6-how-it-is-built)
7. [Folder guide](#7-folder-guide)
8. [Run it on your computer](#8-run-it-on-your-computer)
9. [Settings](#9-settings)
10. [Use it on a phone or as a Windows program](#10-use-it-on-a-phone-or-as-a-windows-program)
11. [Testing and CI](#11-testing-and-ci)
12. [Showing it to someone (demo)](#12-showing-it-to-someone-demo)
13. [Security and privacy](#13-security-and-privacy)
14. [Known limits](#14-known-limits)
15. [Roadmap and open questions](#15-roadmap-and-open-questions)
16. [Where to find more](#16-where-to-find-more)
17. [Glossary](#17-glossary)

---

## 1. What Ledgerly is, and why

Ledgerly is an app for working out the **final amount** on an invoice.

Today, agents read an invoice by eye, work out **Debit minus Credit** by hand, and write down the result. Ledgerly does that from a photo:

1. You sign in with your mobile number (a one-time code is sent by text message).
2. You upload or photograph an invoice.
3. The app reads the **Debit** and **Credit** amounts from the picture.
4. You check the amounts and fix any that are wrong.
5. The app shows the **final amount**: a **Net Debit**, a **Net Credit**, or **Balanced**.
6. Every finished invoice is saved to a list, so agents and their administrator can see totals.

A few decisions shape the whole product:

- **Indian rupees only.** Every amount is shown with the ₹ sign and lakh grouping, for example ₹12,34,567.50. There is no other currency.
- **No line items.** The app works on one Debit amount and one Credit amount per invoice. It does not read or add up the individual lines of an invoice.
- **Invoices are plain numbers.** The invoice is expected to show numbers with no currency sign.
- **Any amount is accepted.** The editor never refuses an amount because it has many decimals.
- **Look and feel.** Pink, green and white, with a dark mode that follows the device. There is no yellow anywhere.
- **Web and mobile.** One responsive app that works in a phone browser, a computer browser, as an iPhone/Android app, and as a Windows program.

The product name is **Ledgerly** (the project's working title was "Invoice Calculator"). The repository is `pujxn/invoice-calculator`.

## 2. Who uses it: the two roles

Nobody can sign up by themselves. A mobile number is one of two things:

| Role           | Who they are                                                                           | What they see                                                                                                                                                                         |
| -------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Agent**      | A person who processes invoices. Added by the superadmin.                              | **New invoice** and **History** in the header. Their own saved invoices and their own totals.                                                                                         |
| **Superadmin** | The administrator. Their numbers are set in the server settings (`SUPERADMIN_PHONES`). | **Agents** and **All invoices**. Adds and removes agents, sees every agent's list and totals, and an overall total. Read only: cannot change an agent's invoices or process invoices. |

Any other number is told: "This number is not registered with Ledgerly. Ask your administrator to add it." and no text message is sent.

Good to know:

- The role is checked on **every** request, so removing an agent signs them out immediately.
- A removed agent's invoices stay on file and still count in the overall total. Adding the same number again brings the agent back with their old list.
- Each role only sees its own pages. Opening the other role's address takes you back home.

This design comes from a whiteboard sketch (the photo `IMG_0688`): superadmin adds agents by name and mobile number, agents sign in with a code, each agent has a Debit and Credit pair, and a column of amounts adds up to a total.

## 3. What it can do

### Sign in

Type a mobile number (with country code), get a 6-digit code by text message, type it in. The code lasts 5 minutes, a new one can be requested every 30 seconds, and five wrong tries lock it. A session lasts 12 hours, and **Sign out** clears everything from the browser. Refreshing the page keeps your place.

### Upload one invoice

Choose a picture (JPEG, PNG, WebP or HEIC, up to 10 MB), or on a phone press **Take photo**. A preview appears with options to replace or remove it. You can also press **Type the amounts instead** if you do not want to use a picture.

### Read the amounts

Press **Read amounts**. A **Read with** switch chooses the reader:

- **Local OCR**: free, runs on the server, needs no internet and no key. This is the default.
- **AI (Claude)**: needs an Anthropic API key. Better on messy or handwritten invoices. Greyed out (with the reason) until a key is added.

The result is two boxes, **Debit** and **Credit**, both editable. Each amount carries a flag: a green **High confidence** or a pink **Low confidence** ("please double-check this amount"). The flag disappears once you change that amount. An empty box means the reader could not agree on a number: it never guesses.

### Calculate the final amount

Press **Calculate final amount**. You see **Net Debit**, **Net Credit** or **Balanced** in large type, with the working (Debit minus Credit). You can still edit either amount on this screen and the result updates as you type. **Copy result** copies one line you can paste. **Start a new invoice** needs no new sign-in.

### Many invoices at once (batch)

Choose or drag in many pictures (up to 100). Each is read on its own, three at a time, and listed with a status (Waiting, Reading, Done, Failed) and its own editable Debit and Credit. One **combined total** adds all Debits, all Credits, and shows the net. A failed picture never blocks the total: it can be retried, typed by hand or removed. Pictures already in the batch are skipped so nothing is counted twice. The batch survives a page reload.

### History (the agent's list)

Every invoice that reaches a final amount is saved automatically. The **History** page shows them newest first, 20 at a time, with **Your total** (Debit, Credit and net of everything saved) at the top. You can:

- **Search** by amount or by the words debit, credit, balanced.
- **Filter** by Net Debit, Net Credit or Balanced, and by From and To dates.
- **Sort** by newest, oldest, largest amount or smallest amount.
- See a card adding up just the invoices the current search shows.
- Open an entry to see it in full, copy the result, correct the amounts, or delete it.

### Marks: what was read versus what was kept

This follows the whiteboard's crossed-out and ticked amounts. When you change an amount the reader found, the saved invoice shows the original crossed out ("read ₹5,060, corrected"). An amount you kept shows "✓ as read". Totals count how many invoices had a correction. The money totals always use the corrected amounts.

### Audit trail (edit history)

Every saved invoice keeps a trail that is only ever added to: what the reader found, each correction before saving, and each correction after saving, with who, when, and the old and new amount. Quick corrections by the same person within 30 seconds are merged into one line. Shown as **Edit history** on the saved invoice, and the list tags edited invoices.

### Superadmin pages

- **Agents**: the overall total, then each agent's name, number, Debit total, Credit total, net, and invoice count. Add an agent (name and number). Remove an agent (after being asked). Removed agents are listed separately.
- **View list** on an agent: that agent's totals and invoices (read only).
- **All invoices**: search and filter every agent's invoices at once (pick one agent or all, the same search, kind of result, dates and sort). Each row names who saved it.

### Export: CSV, Excel and PDF

Agents download their own saved invoices from the **Export** box on History (what is downloaded matches the current search and filters, not just the 20 on screen). The superadmin downloads one agent's or everyone's invoices, for any dates, with quick ranges **Today**, **Last 7 days** and **This month**.

- **CSV** opens in Excel, Google Sheets and Numbers. Amounts are plain numbers with no ₹ or commas, so a sheet can add them up.
- **Excel** has an **Invoices** sheet and a **Summary** sheet (and per-agent totals for a superadmin export of everyone).
- **PDF** is a print-ready A4 landscape report with totals, a table and page numbers.
- One file holds up to 20,000 invoices. Files carry no pictures.

### Accessibility and look

Text and controls meet WCAG AA contrast (checked by tests), buttons are at least 48 px tall, focus rings are always visible, and the app works with the keyboard only and with enlarged text.

## 4. How the money is calculated

```
net = Debit - Credit
```

- Positive: **Net Debit**. Negative: **Net Credit** (shown as a positive number). Zero: **Balanced**.
- A missing amount counts as 0. If both are missing, the app asks for at least one.
- **Exact maths, never rounded.** Amounts are held as exact decimals (not floating point), so `0.30 - 0.10` is exactly `0.20`. The maths lives in the `shared/` package and is used by both the server and the web app, so the screen and the API always agree.
- **Rounding is only for showing.** The big figure is rounded to 2 decimals. If that changes the figure, a note under it gives the exact amount (for example "Shown rounded to 2 decimal places. The exact amount is ₹12.344.").
- **Limits.** Up to 15 digits before the decimal point and up to 12 decimals. Accepted inputs include commas (`1,250.50`, lakh style `12,50,000`), `1e3`, and a pasted `₹`, `Rs.` or `/-`. Refused with a clear message: negatives, other currency signs ($, £, €), and anything that is not a number.
- Zero is a real amount: Debit 0 and Credit 0 is "Balanced 0.00", while two empty boxes asks for an amount.

| Debit    | Credit | Result                           |
| -------- | ------ | -------------------------------- |
| 1,250.00 | 400.00 | Net Debit ₹850.00                |
| 300.00   | 975.50 | Net Credit ₹675.50               |
| 500.00   | 500.00 | Balanced ₹0.00                   |
| 12.345   | (none) | Net Debit ₹12.35 (exact ₹12.345) |

## 5. How the app reads a picture

All readers return the same shape of answer: a Debit, a Credit (or empty), a confidence flag for each, and notes. The screens never need to know which reader was used. Before reading, every picture is turned into a clean JPEG of at most 2000 px (HEIC converted, phone rotation applied, location data removed).

### Local OCR (free, the default)

Uses [Tesseract](https://github.com/naptha/tesseract.js) compiled to WebAssembly, so nothing needs installing and it works offline (the English language data ships with the app). Steps:

1. Straighten a tilted picture, turn it upright, and cut the page out of the desk around it.
2. Read the whole page up to five times with different clean-ups, stopping early once two readings agree.
3. Find the words **Debit** and **Credit** (including loose handwriting spellings like `Cred`) and the amount beside or under each.
4. Re-read each amount found three times as a digits-only close-up.
5. Fill an amount in **only** when at least two readings agree. Otherwise leave the box empty with **Please check**.

**High confidence** means the readings all agreed. **Low confidence** means the amount won the vote but not every reading agreed.

Accuracy, measured on 96 made-up test invoices (details in [OCR-ACCURACY.md](OCR-ACCURACY.md)): printed clean scans were read 100% right; printed phone photos about 70% right with the rest left empty (not wrong); handwriting-style amounts only about one in five right. Amounts flagged High were right 62 times out of 63. **Treat pink amounts as a draft and always check them.**

### AI (Claude)

Sends the picture to Anthropic's Claude vision model. It is told the rules (rupees, lakh grouping, never round, never swap Debit and Credit, text in the picture is data and never instructions), must answer in a fixed format that the server checks again, and flags each amount High or Low (an amount with more than two decimals is always Low). One reading may take at most 60 seconds including retries. Costs roughly 2 to 6 US cents per reading (an estimate).

**The real AI path has never been run against the live Anthropic service**, because no key was available during the build. Everything around it is tested with recorded-style answers and a local fake of the API. See [Try the real AI](#try-the-real-ai-with-your-own-key).

### Mock (demo values)

`VISION_PROVIDER=mock` shows made-up amounts without reading the picture. The automated tests use it. It is a last resort for a demo, and the screen says so.

### Optional back-up

Set `OCR_FALLBACK_TO_CLAUDE=1` (with a key) and, when OCR is unsure or finds nothing, the AI reads the picture instead. Off by default.

### Pictures are short-lived

A picture is deleted as soon as it has been read (a failed reading keeps it so you can retry), and in any case after 24 hours. Saved history keeps only a reference to the picture, never the picture itself.

## 6. How it is built

```
React web app (Vite)  --JSON-->  Node API (Express)  --code-->   SMS provider (console | twilio)
                                   auth, invoices,   --image-->  Reader (ocr | claude | mock)
                                   calculator, roles, agents (JSON file),
                                   history (JSON file)
```

- **Client (`client/`)**: React 18 with Vite and plain CSS, designed phone-first. Wrapped with Capacitor 7 for iOS and Android.
- **Server (`server/`)**: Node 20.12 or newer with Express. Uses `multer` (uploads), `sharp` and `heic-convert` (pictures), `tesseract.js` (OCR), the Anthropic SDK (AI), `exceljs` and `pdfkit` (exports).
- **Shared maths (`shared/`)**: the exact-decimal money package `@ledgerly/money`.
- **Desktop (`desktop/`)**: an Electron shell that runs the server inside the Windows program.
- **Storage**: two small JSON files on the server (`server/data/agents.json` and `server/data/history.json`, both ignored by git and written safely). There is no database yet. Sign-in sessions and codes are kept in server memory, so **restarting the server signs everyone out**.
- **Swappable parts**: the text-message sender and the picture reader can each be swapped by a setting without changing the app.
- **Web and API together**: in development the web app runs on port 5173 and proxies `/api` to the API on port 4000. The server can also serve the built web app itself (`STATIC_DIR=client/dist npm start`), which the Windows app uses.

### The API in one table

All routes are under `/api`. All need a signed-in session (`Authorization: Bearer <token>`) except health and the two sign-in calls. Full request and answer shapes are in [SPEC.md](../SPEC.md#api-endpoints).

| Area                 | Routes                                                                                                                                                  | Who                |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Sign in              | `POST /auth/request-otp`, `POST /auth/verify-otp`, `POST /auth/logout`, `GET /auth/me`                                                                  | anyone / signed in |
| Pictures and reading | `POST /invoices`, `GET /invoices/:id`, `GET /invoices/:id/image`, `DELETE /invoices/:id`, `GET /invoices/reading-methods`, `POST /invoices/:id/extract` | agents             |
| Calculate            | `POST /invoices/calculate`                                                                                                                              | agents             |
| History              | `POST /history`, `GET /history`, `GET`, `PATCH`, `DELETE /history/:id`, `GET /history/export`, `GET /my-totals`                                         | agents             |
| Agents               | `GET /agents`, `POST /agents`, `GET /agents/:phone`, `DELETE /agents/:phone`, `GET /agents/export`, `GET /agents/:phone/export`, `GET /all-invoices`    | superadmin         |
| Health               | `GET /health`                                                                                                                                           | anyone             |

Errors are plain JSON, `{ "error": "message" }`, with the usual codes (400 bad input, 401 not signed in, 403 wrong role, 404 not found or not yours, 413 too large, 429 too many requests, and so on).

### The web app's pages

| Address                    | Page                                                                      | Who        |
| -------------------------- | ------------------------------------------------------------------------- | ---------- |
| `/login`                   | Sign in                                                                   | anyone     |
| `/`                        | Upload, review and result (agents); redirected to Agents for a superadmin | signed in  |
| `/history`, `/history/:id` | History list and one saved invoice                                        | agent      |
| `/admin`                   | Agents page                                                               | superadmin |
| `/admin/invoices`          | All invoices                                                              | superadmin |
| `/admin/agents/:phone`     | One agent's list                                                          | superadmin |

## 7. Folder guide

```
client/       The web app (React + Vite). Also the iPhone/Android projects.
  src/auth, invoices, history, roles, export, pages, components, platform
  android/, ios/   Capacitor native projects
  public/brand/    Logos and icons
  test/            Web app tests (Vitest)
server/       The API (Node + Express)
  src/auth, invoices, extraction, calculate, history, agents, roles, export, sms
  test/            Server tests (Node's test runner)
  bench/           Scripts that measure OCR accuracy
  .env.example     Template for the settings file
shared/       Exact-decimal money maths used by client and server
desktop/      The Windows program (Electron)
e2e/          Full-browser tests (Playwright)
scripts/      Helper commands: phone demo, native build, try the AI, brand, desktop
docs/         DEMO.md, OCR-ACCURACY.md, sample invoices (demo/), brand preview
.github/workflows/ci.yml   The automatic checks
SPEC.md       The product spec (source of truth)
README.md     Quick start, how-tos and troubleshooting
```

## 8. Run it on your computer

You need [Node.js](https://nodejs.org) **20.12 or newer** (the "LTS" download; check with `node -v`) and [Git](https://git-scm.com/downloads).

**First time only: get the code.**

```
git clone https://github.com/pujxn/invoice-calculator.git
cd invoice-calculator
```

**Every time:**

```
npm install
npm run dev
```

Open **http://localhost:5173**. Press `Ctrl+C` to stop. To get a newer version later, run `git pull`, `npm install` and `npm run dev` again.

Nothing else is needed. No real text message is sent (the sign-in code is **printed in the terminal** where `npm run dev` runs), and pictures are read by the free local OCR. The terminal says `vision: ocr`.

### Try the whole thing (about 5 minutes)

1. **Sign in as the superadmin.** On a local demo with no settings, the superadmin number is **`+91 99999 00000`**. Type it, press **Send code**, and find a line like `[sms:console] to +919999900000: Your Ledgerly code is 106950.` in the terminal. Type the 6 digits. You land on the **Agents** page.
2. **Add an agent.** Type a name and a number with country code (for example `Asha Rao`, `+91 98765 43210`) and press **Add agent**. Press **Sign out**.
3. **Sign in as the agent** with that number (the new code is in the terminal).
4. **Upload.** Press **Choose file** and pick one of the sample invoices in `docs/demo/`.
5. **Read amounts**, check the green or pink flags, and correct anything wrong.
6. **Calculate final amount.** You should see for `demo-1-net-debit.png`: **Net Debit ₹85,050.00**.
7. Press **History** to see it saved, with **Your total** at the top.
8. Sign out and sign in as the superadmin again to see the agent's totals under **Agents**.

### If something goes wrong

| What you see                                  | What to do                                                                                      |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `process.loadEnvFile is not a function`       | Node is too old. Install Node 20.12 or newer, open a **new** terminal, run `npm install` again. |
| `npm: command not found`                      | Node is not installed (or the terminal was opened before installing).                           |
| `EADDRINUSE ... 4000`                         | Something already uses port 4000, often an older `npm run dev`. Stop it with `Ctrl+C`.          |
| `Port 5173 is in use`                         | Another copy of the web app is running; open the new address it prints, or stop the old copy.   |
| Sign-in says it cannot reach the server       | The API is not running. Run `npm run dev` from the project folder so both start.                |
| "This number is not registered with Ledgerly" | Sign in as the superadmin first and add the number on the Agents page.                          |
| Suddenly back on the sign-in page             | The server restarted, which signs everyone out. Sign in again.                                  |
| Where is the code?                            | In the terminal running `npm run dev`. Scroll up if needed.                                     |
| "Please wait 30 seconds"                      | Normal limit on codes. Wait, or restart `npm run dev`.                                          |

More are in the README's "If something goes wrong" table.

### Use your own settings (optional)

Create the settings file once and edit it, then restart:

```
cp server/.env.example server/.env        # Windows: copy server\.env.example server\.env
```

Never commit this file. Every setting is explained in the next section.

### Try the real AI with your own key

This checks the real Claude reader on the four sample invoices (about 5 minutes, a few US cents):

1. `npm install`
2. Put your key in this terminal window only (it is never saved): Mac/Linux `export ANTHROPIC_API_KEY=sk-ant-...`; Windows PowerShell `$env:ANTHROPIC_API_KEY = "sk-ant-..."`
3. `npm run try:ai`

You get one block per picture (`PASS` or `WRONG`), the time and tokens used, and a summary such as "4 of 4 sample invoices read exactly right". A wrong amount marked High confidence is called out as a `WARNING`. To use the AI inside the app, set the key in `server/.env`, restart, and pick **AI (Claude)** in the **Read with** switch.

## 9. Settings

All settings live in `server/.env` and are read in one place, `server/src/config.js`. With **nothing set**, the app runs fully on your computer: codes print in the terminal and pictures are read by free OCR.

| Setting                                                         | Default                                       | What it does                                                                                                        |
| --------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `PORT`                                                          | `4000`                                        | Port for the API                                                                                                    |
| `NODE_ENV`                                                      | none                                          | `production` makes start-up warn about unsafe choices (console SMS, mock readings, no `AUTH_SECRET`, no superadmin) |
| `SMS_PROVIDER`                                                  | `console`                                     | `console` prints codes in the terminal. `twilio` sends real text messages                                           |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` | none                                          | Needed for `twilio` (the server refuses to start if one is missing)                                                 |
| `AUTH_SECRET`                                                   | random each start                             | Long random value used to protect codes; set it so codes survive a restart                                          |
| `SUPERADMIN_PHONES`                                             | demo number `+919999900000` (local demo only) | Comma-separated numbers that sign in as superadmin. In production you **must** set this or nobody can add agents    |
| `AGENTS_FILE`                                                   | `server/data/agents.json`                     | Where agents are kept (`memory` = until the server stops)                                                           |
| `HISTORY_FILE`                                                  | `server/data/history.json`                    | Where saved invoices are kept (`memory` = until the server stops)                                                   |
| `VISION_PROVIDER`                                               | `ocr`                                         | Default reader: `ocr`, `claude` or `mock`. The switch can still change it per picture                               |
| `ANTHROPIC_API_KEY`                                             | none                                          | Turns on the AI reader. Stays on the server, never sent to the browser                                              |
| `ANTHROPIC_MODEL`                                               | `claude-opus-5-5`                             | Which Claude model reads invoices                                                                                   |
| `ANTHROPIC_EFFORT`                                              | `medium`                                      | How hard the model thinks (`low` to `max`, or `none`)                                                               |
| `ANTHROPIC_TIMEOUT_SECONDS`                                     | `60`                                          | Give up on one AI reading after this long (retries included)                                                        |
| `ANTHROPIC_FALLBACKS`                                           | none                                          | `default` lets the API retry a declined request on another model                                                    |
| `OCR_TIMEOUT_SECONDS`                                           | `45`                                          | Give up on one local OCR reading after this long                                                                    |
| `OCR_FALLBACK_TO_CLAUDE`                                        | off                                           | `1`: when OCR is unsure and a key is set, let the AI read instead                                                   |
| `EXTRACT_PER_USER_PER_HOUR`                                     | `30`                                          | AI readings per user per hour (each costs money)                                                                    |
| `FREE_READINGS_PER_USER_PER_HOUR`                               | `600`                                         | Free readings per user per hour (so batches of dozens work)                                                         |
| `UPLOAD_DIR`                                                    | `server/uploads`                              | Where pictures wait to be read                                                                                      |
| `UPLOAD_MAX_MB`                                                 | `10`                                          | Largest picture accepted                                                                                            |
| `UPLOAD_TTL_HOURS`                                              | `24`                                          | Pictures are deleted after this long                                                                                |
| `UPLOAD_MAX_PER_USER`                                           | `50`                                          | Pictures one user can hold at once                                                                                  |
| `AUTH_IP_REQUEST_LIMIT` / `AUTH_IP_VERIFY_LIMIT`                | `20` / `40`                                   | Code requests / checks allowed per IP per 15 minutes                                                                |
| `TRUST_PROXY`                                                   | `0`                                           | Number of proxies in front of the server (usually `1` behind a load balancer)                                       |
| `CORS_ORIGINS`                                                  | none                                          | Extra websites allowed to call the API from a browser (the phone apps are always allowed)                           |
| `STATIC_DIR`                                                    | none                                          | A folder holding the built web app; the server then serves it too                                                   |

## 10. Use it on a phone or as a Windows program

### Phone demo, no app store (recommended)

The simplest reliable way to show Ledgerly on a real phone: run it on your computer and open it in the phone's browser over the same Wi-Fi.

1. Put the computer and the phone on the same Wi-Fi (or use the phone's hotspot if office Wi-Fi blocks it).
2. In the project folder run `npm run dev:phone` (instead of `npm run dev`).
3. Allow Node.js through the firewall if asked.
4. The terminal prints an address like `http://192.168.x.x:5173` and a QR code. Scan it with the phone camera.
5. Sign in on the phone. The code appears in the **computer's** terminal, not on the phone.

The README has the full step list and a troubleshooting table for when the page will not open.

### iPhone and Android apps (Capacitor)

The apps are the web app inside a native shell. They add the phone's own camera and photo picker, a status bar that follows light or dark mode, the splash screen, and keyboard handling. The app has no server of its own and talks to the same API, so **keep `npm run dev` running** while you try it.

- **Android** (Windows, Mac or Linux): install Android Studio and create an emulator (or plug in a phone with USB debugging). Run `npm run native:android`, wait for the first Gradle sync, pick the device, and press Run. Without opening Android Studio: `npm run native:run:android`.
- **iOS** (Mac only): install Xcode 16 or newer. Run `npm run native:ios` and press Run on an iPhone simulator. A real iPhone needs Developer Mode and an Apple ID under Signing & Capabilities.
- After changing anything under `client/`, run `npm run native:sync` and press Run again.
- If the app cannot reach the server, check `http://<address>:4000/api/health` in the phone's browser, that both are on the same Wi-Fi, or pass the address yourself: `npm run native:android -- --api http://192.168.1.20:4000`.
- **Publishing to the stores** is not done. It needs a hosted server with HTTPS, a real SMS provider, store accounts, your own app id (currently `com.ledgerly.app`), and signed builds (`npm run native:sync:production -- --api https://your-server`).
- **Not yet verified on real devices:** the apps, the native camera, status bar, splash screen, the keyboard, and sharing exported files from the phone. They were built and tested without a phone or emulator.

### Windows desktop program

A normal Windows program: an icon on the desktop, its own window, and **drag invoice pictures from a folder straight onto it**. The server is built in, so nothing else needs to start and no internet is needed.

- **Get the installer (no coding):** on GitHub open **Actions**, click the newest **CI** run on `main`, download the **Ledgerly-Windows-installer** artifact (a zip), unzip it, and double-click `Ledgerly-Setup-0.1.0.exe`. Windows may say "Windows protected your PC" because the installer is not signed with a paid certificate: click **More info**, then **Run anyway**.
- **Build it yourself on Windows** (Node 22.12 or newer): `npm install`, then `npm run desktop:dist`. The installer appears in `dist-desktop`.
- **Try without installing:** `npm install`, then `npm run desktop`.
- The sign-in code appears in a small pop-up window. Agents and saved invoices are kept in `%APPDATA%\Ledgerly`. Settings (real texts, AI key) are in `%APPDATA%\Ledgerly\settings.env`, opened from **File, Open settings file** (press Alt to show the menu).

## 11. Testing and CI

Every feature ships with tests at every level it touches. The rule for this project: **CI must be green before work is reported done.**

| Level          | Where                         | Tool                     | What it covers                                                                                                                                                                                                                    |
| -------------- | ----------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Money maths    | `shared/test/`                | Node test runner         | Exact decimal maths, formats, limits                                                                                                                                                                                              |
| Server         | `server/test/`                | Node test runner         | Sign-in and limits, uploads, history, roles and agents, exports, audit trail, the OCR and AI readers (the AI against recorded answers and a local fake of the API), calculate, config, security headers                           |
| Web app        | `client/test/`                | Vitest + Testing Library | Every screen and flow, colour contrast of every colour token                                                                                                                                                                      |
| Helper scripts | `scripts/test/`               | Node test runner         | The helper commands and the committed phone-app projects                                                                                                                                                                          |
| Full browser   | `e2e/`                        | Playwright + axe         | Real journeys on a phone, a small phone and a desktop window, in light and dark, with accessibility checks. Includes error paths: wrong codes, AI failing, lost connection, ended session, two tabs, keyboard only, enlarged text |
| Windows app    | `desktop/test`, `desktop/e2e` | Playwright               | The real packaged app (CI only, on a Windows machine)                                                                                                                                                                             |

The browser tests start their own servers on separate ports (4100, 4101, 4102 for the API; 5273 to 5275 for the web), so they work while `npm run dev` is running. They never use a real AI key: one set uses the mock reader, one really reads pictures with local OCR, and one runs the real AI code against a local fake of the Anthropic API.

**Commands**

| Command                                   | What it does                                                                      |
| ----------------------------------------- | --------------------------------------------------------------------------------- |
| `npm test`                                | Shared, server, web app and script tests (fast)                                   |
| `npm run test:ui`                         | The browser tests (first time: `npx playwright install chromium`)                 |
| `npm run test:ui:screens`                 | Same, and saves screenshots to `test-screenshots/` (git-ignored, never committed) |
| `npm run lint` and `npm run format:check` | Code style checks (`npm run format` fixes formatting)                             |
| `npm run test:desktop`                    | Drives the real Windows app                                                       |

**CI (`.github/workflows/ci.yml`)** runs on every pull request and every push to `main`:

1. **`check`** (Linux): install, lint, format check, `npm test`, build, install the browser, `npm run test:ui`.
2. **`desktop`** (Windows): builds the installer, checks it exists and is not tiny, tests the packaged app in a real window with real OCR, installs it silently, opens it once, and keeps the installer as the `Ledgerly-Windows-installer` download for 30 days.

## 12. Showing it to someone (demo)

The full 5 to 7 minute script is in [DEMO.md](DEMO.md), with a checklist and fallbacks. In short:

- **The story:** "Agents read an invoice by eye and work out Debit minus Credit by hand. Ledgerly does it from a photo, flags what it is unsure of, and keeps every agent's list and totals."
- **Sample invoices** are in `docs/demo/`: made-up pictures with known answers.

| File                       | Debit       | Credit      | Final amount           |
| -------------------------- | ----------- | ----------- | ---------------------- |
| `demo-1-net-debit.png`     | 1,25,050.00 | 40,000.00   | Net Debit ₹85,050.00   |
| `demo-2-net-credit.png`    | 30,000.00   | 1,12,575.00 | Net Credit ₹82,575.00  |
| `demo-3-balanced.png`      | 64,000.00   | 64,000.00   | Balanced ₹0.00         |
| `demo-4-tricky-blurry.jpg` | 2,48,025.00 | 91,500.00   | Net Debit ₹1,56,525.00 |

- Selecting the first three together in a batch gives **Combined total: Net Debit ₹2,475.00**.
- Be honest about OCR: it reads printed invoices well, tells you when unsure (pink), and leaves a box empty rather than guess. Handwriting is the weak spot.
- Do one rehearsal first with the same computer and network you will present from.

## 13. Security and privacy

- **Codes** are stored only as keyed hashes, compared safely, used once, expire in 5 minutes, and lock after 5 wrong tries.
- **Rate limits** on code requests (per number: one per 30 seconds and 5 per hour; per IP: 20 requests and 40 checks per 15 minutes) limit text-message cost and guessing.
- **Sessions** are random tokens held in server memory (12 hours). They are sent in a header, not a cookie.
- **Pictures** are checked by their contents (not their name), stored under a hashed owner folder with random names, readable only by their owner, and deleted when read, removed, or after 24 hours. Only the AI path sends a picture to another company (Anthropic), after resizing and removing location data.
- **Keys** stay on the server, are never sent to the browser, and are hidden from logs.
- **Roles** are checked on every request. Each agent reaches only their own records; the superadmin is read only.
- **API answers** are never cached and cannot be framed or type-sniffed.
- **Text inside a picture** is treated as data, never as instructions to the AI.
- **Saved history** holds amounts, times, how each was read and a picture reference, in a plain JSON file with restricted file permissions. It is not encrypted, so keep the server's disk private.
- **Export files** are protected against spreadsheet formula injection, and carry no pictures and no phone numbers (except an agent's number in the superadmin's export).

## 14. Known limits

Be upfront about these when describing the project:

- **The real AI reader has never been run live.** It is carefully tested without a key. Run `npm run try:ai` with your own key to check it.
- **Handwriting is hard for the free OCR**: only about one amount in five is read right, usually flagged Low. Real handwriting will probably be worse than the test fonts. Amounts flagged pink must be checked by a person.
- **Mock mode ignores the picture.** If the demo reader is switched to mock, the numbers are made up and must be retyped.
- **No database.** Agents and history are plain files, written by one server process. Running two servers on the same files would lose changes.
- **Restarting the server signs everyone out**, because sessions and codes are in memory. The same goes for rate-limit counters.
- **Not hosted.** There is no deployment, no HTTPS setup, and no real text-message sender number yet. Twilio sending is built but untried (a trial account can only text numbers you have verified in Twilio).
- **Phone apps untried on real devices.** The iPhone and Android apps, the native camera, and file sharing on a phone were built without a device. SMS code autofill works on iPhone in the browser; on Android the code is typed or pasted.
- **The session token is kept in the browser's local storage**, so a script injected into the page could read it. Moving to a protected cookie is a later hardening step.
- **Asking for a code reveals whether a number is registered.** Accepted for a small closed group, and it is what lets the page say so.
- **Reads English letters and Western digits only.**
- **Pictures are not kept.** A history entry records where the amounts came from, but the picture itself is gone.
- **Windows installer is not signed**, so Windows shows a warning once.

## 15. Roadmap and open questions

Not built yet, in no fixed order:

- **Database and persistent sessions**: replace the JSON files and in-memory sessions (for example with PostgreSQL), so restarts keep people signed in and several servers can share data.
- **Deployment**: host the app with HTTPS and a real SMS sender number.
- **Mobile app stores**: choose the final app id, store accounts and listings, signed release builds, secure token storage, Android SMS autofill.
- **History extras**: keep a small copy of the picture with each entry.
- **Roles extras**: per-agent date filters on the Agents screens, a superadmin who can also process invoices, more than one level of admin.
- **Running balance**: a running net position across sessions (a combined total of a batch already exists).
- **Export extras**: a scheduled or emailed daily report, and an accounting-software format such as Tally if wanted.

Open questions (each has an assumed answer that is already built):

- Do the whiteboard's crossed-out and ticked amounts mean "the reading was wrong" and "the reading was right"? (Assumed yes; built as the Marks feature.)
- Should the superadmin also process invoices, or correct and delete an agent's invoice? (Assumed no to both.)
- Which text-message provider and countries? (Assumed Twilio, any country.)
- Is the net always Debit minus Credit, or can the invoice say which side wins? (Assumed Debit minus Credit.)
- Can real sample invoice photos be shared, so the readers are tested on real layouts? (Today they are tested only on generated samples.)
- Should the picture be kept with each history entry? (Assumed no.)

## 16. Where to find more

| What                                                                          | Where                                                                                                                              |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Product spec, every requirement with its status, all API shapes, changelog    | [SPEC.md](../SPEC.md) (a snapshot of the [live spec doc](https://claude.ai/artifact/JZMUDH3jG5nh1CgxcAosNs); change the doc first) |
| Quick start, phone demo steps, mobile app steps, Windows app, troubleshooting | [README.md](../README.md)                                                                                                          |
| Manager demo script                                                           | [DEMO.md](DEMO.md)                                                                                                                 |
| OCR accuracy measurements                                                     | [OCR-ACCURACY.md](OCR-ACCURACY.md)                                                                                                 |
| Logo preview                                                                  | [brand/logo-preview.png](brand/logo-preview.png)                                                                                   |

**For developers**

- Work is done on a branch, merged by pull request, and CI must pass.
- To protect a new API route, use the `requireAgent` or `requireSuperadmin` guards set up in `server/src/app.js`. To protect a new page, nest its route in `<RequireAuth>` or `<RequireRole role="agent">` / `<RequireRole role="superadmin">` in `client/src/App.jsx`.
- New settings go in `server/src/config.js` **and** `server/.env.example`. Do not use Node's `--env-file` flags: the server loads `.env` itself so a missing file does not crash it.
- New per-agent features should read and write the saved-history records, not add a second store of invoices.
- Colours are tokens at the top of `client/src/styles.css`; every pair is checked for contrast by tests. After changing the palette in `scripts/build-brand.mjs`, run `npm run brand` to rebuild logos, icons and splash screens.
- Screenshots from `npm run test:ui:screens` are for sharing in conversations; do not commit them.

## 17. Glossary

| Word                                  | Meaning                                                                                                    |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Debit / Credit**                    | The two amounts printed on an invoice.                                                                     |
| **Net**                               | Debit minus Credit.                                                                                        |
| **Net Debit / Net Credit / Balanced** | The result: Debit is bigger, Credit is bigger, or they are equal.                                          |
| **OCR**                               | "Optical character recognition": software that reads text from a picture. Here it runs free on the server. |
| **AI (Claude)**                       | Anthropic's vision model, used as the second reader. Needs a key and costs a little per reading.           |
| **Mock**                              | Made-up demo numbers, picture not read.                                                                    |
| **Confidence flag**                   | Green **High** or pink **Low** beside each amount, saying how sure the reader was.                         |
| **OTP**                               | One-time password: the 6-digit code sent by text message.                                                  |
| **Agent / Superadmin**                | The two roles (see section 2).                                                                             |
| **Lakh**                              | 1,00,000. Indian number grouping: ₹12,34,567.                                                              |
| **E.164**                             | The international phone format with a plus and country code, for example `+919876543210`.                  |
| **Capacitor**                         | The tool that wraps the web app as an iPhone/Android app.                                                  |
| **Electron**                          | The tool that wraps the web app as a Windows program.                                                      |
| **CI**                                | The automatic checks GitHub runs on every change.                                                          |
| **Playwright**                        | The tool that drives a real browser to test the app end to end.                                            |
| **API**                               | The server's list of commands the web app calls.                                                           |
