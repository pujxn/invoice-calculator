<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="client/public/brand/logo-dark.svg" />
    <img src="client/public/brand/logo.svg" alt="Ledgerly" height="64" />
  </picture>
</p>

# Ledgerly

Take a photo of an invoice (or drop in many at once). Ledgerly reads the **Debit** and **Credit** amounts (with free local OCR, or with AI if you add a key), lets you check and correct them, and shows the **final amount** as a Net Debit, a Net Credit or Balanced. With **several invoices at once** it reads each one and shows one **combined total**. People sign in with a one-time code sent by SMS. There are two roles: **agents** process invoices and keep their own list, and a **superadmin** adds and removes agents and sees every agent's list and totals. It is one responsive web app that works on a phone and on a computer.

- Product spec (source of truth): [SPEC.md](SPEC.md), a snapshot of the [live spec doc](https://claude.ai/artifact/JZMUDH3jG5nh1CgxcAosNs). Change the doc first, then update this file.
- Status: sign in, upload, AI reading, calculation, the result screen and a saved history of every invoice all work, in the browser and as an iOS and Android app (see [Run the mobile apps](#run-the-mobile-apps-ios-and-android)). See the requirement table in SPEC.md.
- Want it as a Windows program with an icon and an installer? See [Windows desktop app](#windows-desktop-app).
- Want to show it on a phone? See [Phone demo](#phone-demo-about-10-minutes-to-set-up-no-app-store-no-xcode).
- Want to show it to someone? See the demo script, [docs/DEMO.md](docs/DEMO.md), with sample invoice pictures in [docs/demo/](docs/demo/).

## Quick start

**First time only: get the code.** Install [Node.js](https://nodejs.org) (the "LTS" download, 20.12 or newer) and [Git](https://git-scm.com/downloads) (on a Mac, typing `git` in Terminal offers to install it). Open a terminal (Mac: Terminal; Windows: PowerShell) and run:

```
git clone https://github.com/pujxn/invoice-calculator.git
cd invoice-calculator
```

Later, to get the newest version, open a terminal in that folder and run `git pull`, then `npm install`, then `npm run dev` again.

You need [Node.js](https://nodejs.org) 20.12 or newer (the "LTS" download is fine; Node 22 is tested too). Check with `node -v`. Then, in a terminal in the project folder:

```
npm install
npm run dev
```

Open **http://localhost:5173**. To stop, press `Ctrl+C`.

Nothing else is needed. No real text message is sent (the sign-in code is printed in the terminal where `npm run dev` runs), and no paid AI is called: pictures are read by **free local OCR** that runs on your computer, with no internet and no key. The terminal says `vision: ocr`.

### Try the whole thing (about 5 minutes)

Ledgerly has two roles. Only the **superadmin** and **agents the superadmin has added** can sign in, so you start as the superadmin, add yourself as an agent, then sign in as that agent. (The sign-in code is never sent as a real text here: it is printed in the terminal where `npm run dev` runs.)

1. **Sign in as the superadmin.** On a local demo with no settings, the superadmin number is **`+91 99999 00000`** (the terminal prints it when the server starts). Type it, press **Send code**, then look in the terminal for a line like `[sms:console] to +919999900000: Your Ledgerly code is 106950.` and type the 6 digits into the page. You land on the **Agents** page.
2. **Add an agent.** Under **Add an agent** type a name and a mobile number with its country code, for example `Asha Rao` and `+91 98765 43210`, and press **Add agent**. She appears under **Current agents** with ₹0.00 and 0 invoices. (Numbers that are not added get "This number is not registered with Ledgerly.") Press **Sign out**.
3. **Sign in as the agent.** Use the number you just added; the code is in the terminal again. You see **Welcome, Asha Rao** with **New invoice** and **History** in the header.
4. **Upload.** Press **Choose file** and pick any JPEG, PNG, WebP or HEIC picture (a screenshot is fine), or one of the demo invoices in `docs/demo/`. A preview appears. On a phone there is also **Take photo**.
5. **Read.** Above the buttons is a **Read with** switch: **Local OCR** (free, the default) and **AI (Claude)** (greyed out, with the reason, until you add an API key). Press **Read amounts**. You see **Amounts we found**: a Debit box and a Credit box (both editable), which reader was used, and beside each amount a flag: **High confidence** (green) or **Low confidence** (pink: double-check this one). Only the Debit and Credit amounts are read: Ledgerly has no line items. To type your own, press **Type the amounts instead** after uploading.
6. **Calculate.** Press **Calculate final amount**. You see **Net Debit**, **Net Credit** or **Balanced** in large type, with the working, and a note that the invoice was saved to your history. Change either amount in the boxes below it and the result and the saved copy update at once. **Copy result** copies one line you can paste.
7. **Do a second invoice.** Press **Start a new invoice** (no new sign-in) and repeat steps 4 to 6 with different amounts.
8. **See your list.** Press **History** in the header. At the top is **Your total** (Debit total, Credit total and the net of all your invoices); below it, each invoice, newest first. Open one to correct or delete it. Where you changed an amount that was read, it shows what was read crossed out ("read ₹5,060, corrected"); an amount you kept shows "✓ as read".
   **Search and filter it:** type an amount (such as `1,250`) or a word (`debit`, `credit`, `balanced`) in **Search**; pick **Net Debit**, **Net Credit** or **Balanced** under **Show**; set **From** and **To** dates; and choose **Sort by**: **Newest first**, **Oldest first**, **Largest amount first** or **Smallest amount first**. A card above the list adds up just the invoices you are looking at. **Clear search and filters** starts again.
9. **See it as the superadmin.** **Sign out**, sign in again as `+91 99999 00000` (get the new code from the terminal). The **Agents** page now shows the **Overall total** and Asha's Debit, Credit, net and invoice count. Press **View list** to see each of her invoices (read only), with the same crossed-out and ticked marks, and a **Corrected** count in the totals. Press **Remove**, then **Yes, remove**: she moves to **Removed agents** (her invoices still count in the overall total) and can no longer sign in. Add the same number again and she is back with her list. Press **All invoices** in the header to search every agent's invoices at once: pick an **Agent** (or **All agents**), then use the same search, **Show**, dates and **Sort by**; each row says who saved it, and a card adds up the matches.
10. **Go back and forward.** The browser's Back button (or **Back to the invoice**) returns to the amounts without losing your edits. Refreshing the page keeps your place. **Sign out** clears everything from the browser.

Things worth trying: a wrong code (4 tries left, then the code locks), a PDF instead of a picture, a picture over 10 MB, a HEIC photo, any amount such as Debit `12.345` (accepted, shown as `₹12.35` with a note giving the exact `₹12.345`; up to 15 digits and 12 decimals), `0.001`, `1e3`, `Rs. 500/-`, `£5` or `abc` (refused with a message), both boxes empty, and Debit `0.30` with Credit `0.10` (exactly `0.20`). Everything is in Indian rupees (₹, lakh grouping like ₹12,34,567.50).

### Phone demo (about 10 minutes to set up, no app store, no Xcode)

The simplest reliable way to show Ledgerly on a real phone: run it on your computer and open it in the phone's browser over the same Wi-Fi. It is the same app, full screen, with the phone's own camera. Nothing is installed on the phone. Works on a Mac or Windows computer, and on an iPhone or an Android phone.

**Once, on the computer.** Have the app ready as in "Quick start" (Node installed, the code downloaded, `npm install` done). Run `git pull` and `npm install` again to get the newest version.

**Get some invoice pictures onto the phone.** The four samples are in the `docs/demo/` folder. Send them to the phone so they are in its photo library: AirDrop (Mac to iPhone), or email them to yourself, or WhatsApp / Google Drive / Google Photos, then save them to the phone's photos. You can also print one and photograph it, or use real handwritten or printed invoices.

**On the day.**

1. **Same Wi-Fi.** Connect the computer and the phone to the same Wi-Fi network. Office "guest" Wi-Fi often blocks phones from reaching computers; if the page will not open (step 5), use a hotspot instead: turn on **Personal Hotspot** (iPhone) or **Hotspot** (Android) on the phone and connect the computer to it. The phone then talks to the computer over its own hotspot.
2. **Start it.** Open a terminal in the project folder (Mac: Terminal; Windows: PowerShell) and run:
   ```
   npm run dev:phone
   ```
   (Use this instead of `npm run dev`. On Windows, if PowerShell says "running scripts is disabled", run `npm.cmd run dev:phone`, or use Command Prompt.)
3. **Allow it through the firewall.** The first time, Windows asks "Allow Node.js JavaScript Runtime to communicate on private networks?" Tick **Private networks** and press **Allow access**. A Mac may ask "Do you want the application node to accept incoming network connections?": press **Allow**. If you pressed Cancel by mistake, stop with `Ctrl+C` and run it again.
4. **Read the screen.** The terminal prints a box: **On the phone, open: http://192.168.x.x:5173**, and a square QR code. (If port 5173 or 4000 is already used by another program, it picks the next free ports by itself and prints the right address, so always use the address it prints.)
5. **Open it on the phone.** Point the phone's camera at the QR code and tap the link that appears, or type the address into Safari (iPhone) or Chrome (Android). You should see the Ledgerly sign-in page. Test this first: if it does not open, see the table below.
6. **Sign in.** On the phone type the superadmin number `+91 99999 00000` and tap **Send code**. The code is **not** sent to the phone: look at the computer's terminal for `Your Ledgerly code is 123456`, and type those 6 digits on the phone.
7. **Add yourself as an agent** (only once, and best done before the demo). On the **Agents** page type a name and your mobile number with the country code (for example `+91 98765 43210`), tap **Add agent**, tap **Sign out**, and sign in again with that number (the new code is in the terminal).

**The phone demo script (about 4 minutes).** Signed in as the agent:

1. **One invoice with the camera.** On **Upload your invoice** tap **Take photo**, allow the camera if asked, and photograph a printed invoice (flat, bright, whole page in view). Tap **Read amounts**. Show the **Debit** and **Credit** amounts and the green **High confidence** or pink **Low confidence** flag beside each. Say: "Pink means the reader was not sure, so a person checks it." Tap an amount, correct it, and the pink flag goes away.
2. **The final amount.** Tap **Calculate final amount**: **Net Debit**, **Net Credit** or **Balanced** in large type, with the working. Tap **Start a new invoice**.
3. **Many at once.** Tap **Choose file** (or **Several invoices at once**), choose **Photo Library**, tick `demo-1-net-debit`, `demo-2-net-credit` and `demo-3-balanced`, and confirm. Each invoice shows Waiting, Reading, then Done. When it says **All 3 finished** you see the **Combined total: Net Debit ₹2,475.00**. Change one amount and the total moves.
4. **A tricky one.** Add `demo-4-tricky-blurry` with **Add more invoices**. Show that it is either flagged pink or left empty with **Please check**, rather than guessed. Say: "It would rather ask than be wrong."
5. **History.** Tap **History** in the header: every invoice you finished is saved, with **Your total** above. Say: "The administrator sees each agent's list and total." (Sign in as the superadmin on the computer to show this big.)
6. **Dark mode.** Switch the phone to dark mode in its settings and the colours follow.

**Make it look like an app (optional).** On an iPhone in Safari tap the Share button, then **Add to Home Screen**, then **Add**. On Android in Chrome tap the three dots, then **Add to Home screen** (or **Install app**). A Ledgerly icon appears and opens the page without the browser's address bar (on Android over plain `http` a thin browser bar may remain). It only works while `npm run dev:phone` is running on the computer and the phone is on the same network, and the home-screen copy asks you to sign in again. Do this before the demo and open it once to check.

**If the page will not open on the phone.**

| What you see                                                   | What to do                                                                                                                                                                                                                                        |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The phone says "cannot connect" or just loads forever          | Check the phone and computer show the same Wi-Fi name, and the phone is not on mobile data (turn mobile data off). Check you typed the address the terminal printed (it can change each day or on another Wi-Fi). Then try the hotspot in step 1. |
| Works on the computer, not the phone                           | The firewall is blocking it. Windows: Start, type "Allow an app through Windows Firewall", then **Change settings**, find **Node.js JavaScript Runtime** and tick **Private**. Mac: System Settings, Network, Firewall, allow **node**.           |
| "Could not find this computer's Wi-Fi address" in the terminal | The computer is not on a network. Connect to Wi-Fi and run `npm run dev:phone` again.                                                                                                                                                             |
| It prints an address starting with `10.` or `172.` that is odd | A VPN is on. Turn the VPN off, stop with `Ctrl+C` and run it again.                                                                                                                                                                               |
| Sign-in says it cannot reach the server                        | `npm run dev:phone` is not running any more (or the computer went to sleep). Run it again and reload the page.                                                                                                                                    |
| Last resort                                                    | Show the same screens in the computer's browser at `http://localhost:5173` with Chrome's phone view (F12, then Ctrl+Shift+M; Cmd+Shift+M on a Mac).                                                                                               |

**What about the real iOS or Android app?** The code for it is in the project (see "Run the mobile apps" below), but for a manager demo it is not worth it. It needs Xcode (Mac only, several GB, an Apple ID, and re-signing every 7 days for a real iPhone) or Android Studio (a large install, plus a phone in developer mode or an emulator), it looks identical to the browser version, and it has never been run on a real device yet, so it carries more risk on demo day for no visible gain. The browser route above is the recommended one.

### If something goes wrong

| What you see                                                         | What it means and what to do                                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `process.loadEnvFile is not a function` right after `npm run dev`    | Your Node is too old (18 or older). Install Node 20.12 or newer from https://nodejs.org, open a **new** terminal, check `node -v`, then run `npm install` again.                                                                                                                               |
| `npm: command not found` or `node: command not found`                | Node is not installed, or the terminal was opened before you installed it. Install Node and open a new terminal.                                                                                                                                                                               |
| `Error: listen EADDRINUSE: address already in use 0.0.0.0:4000`      | Something is already using port 4000, often an earlier `npm run dev` still running. Find the terminal that is running it and press `Ctrl+C`. Mac/Linux: `lsof -i :4000` shows the program. Windows: `netstat -ano \| findstr :4000`.                                                           |
| `Port 5173 is in use, trying another one...`                         | Another copy of the web app is running. Vite moves to 5174 and prints the new address; open that one, or stop the old copy first so you always get 5173.                                                                                                                                       |
| The page loads but sign-in says it cannot reach the server           | The API is not running (see the `EADDRINUSE` row), or you started only the web app. Run `npm run dev` from the project root so both start.                                                                                                                                                     |
| "This number is not registered with Ledgerly"                        | Only the superadmin and agents a superadmin has added can sign in. On a local demo sign in as the superadmin `+91 99999 00000`, add the number on the **Agents** page, then sign in with it. To use your own number as superadmin set `SUPERADMIN_PHONES=+91...` in `server/.env` and restart. |
| You are suddenly back on the Sign in page                            | Sessions live in server memory, so restarting `npm run dev` (it restarts itself when you save a server file) signs everyone out. Sign in again; the new code is in the terminal.                                                                                                               |
| Where is the code?                                                   | In the terminal running `npm run dev`, on a line such as `[sms:console] to +44...: Your Ledgerly code is 106950.` Scroll up if more output has appeared since.                                                                                                                                 |
| "Please wait 30 seconds" or "too many requests"                      | Normal limits on codes. Wait, or restart `npm run dev` to reset them.                                                                                                                                                                                                                          |
| `npm install` fails with a permissions error or on a company network | Do not use `sudo`. Make sure the folder is somewhere you own (not `C:\Program Files`), and ask IT about the npm registry if it is blocked.                                                                                                                                                     |
| The browser tests cannot start a browser                             | Run `npx playwright install chromium` once.                                                                                                                                                                                                                                                    |
| Pictures pile up in `server/uploads`                                 | They are deleted automatically after 24 hours, or as soon as they are read. Safe to delete by hand.                                                                                                                                                                                            |

## Windows desktop app

Ledgerly also runs as a normal Windows program: a Ledgerly icon on the desktop and in the Start menu, its own window, and you can **drag invoice pictures from a folder straight onto it**. It is the same app as the web version (same pink, green and white look, dark mode, rupees), and it has the server **built in**, so there is nothing else to start and no internet is needed. Pictures are read with the free OCR on the computer. Built with [Electron](https://www.electronjs.org/), because the server is Node.js and Electron already contains Node.js (the alternative, Tauri, would need a separate Rust toolchain and a separate copy of Node.js to ship alongside).

### Get the installer (no coding)

1. On GitHub open the **Actions** tab, click the newest run of **CI** on the `main` branch, and scroll to **Artifacts** at the bottom.
2. Download **Ledgerly-Windows-installer** (a zip) and unzip it. Inside is **Ledgerly-Setup-0.1.0.exe**.
3. Double-click it. It installs for you only (no administrator password), puts **Ledgerly** on the desktop and in the Start menu, and opens it.
4. Windows may say **"Windows protected your PC"** because the installer is not signed with a paid certificate. Click **More info**, then **Run anyway**. This is expected for a demo build.

To remove it: Windows Settings, Apps, Ledgerly, Uninstall. Your agents and saved invoices are kept in `%APPDATA%\Ledgerly` (paste that into the File Explorer address bar).

### Build the installer yourself, on Windows

You need [Node.js](https://nodejs.org) **22.12 or newer** (the "LTS" download) and [Git](https://git-scm.com/downloads). In PowerShell, in the project folder:

```
npm install
npm run desktop:dist
```

When it finishes, the installer is in the `dist-desktop` folder: `Ledgerly-Setup-0.1.0.exe`. (It downloads a few build tools the first time, so it needs internet and takes a few minutes.)

### Try it without installing

```
npm install
npm run desktop
```

This builds the web app and opens Ledgerly in a window. Close the window to stop it.

### Using it

1. **Sign in.** Type the demo superadmin number **+91 99999 00000** and press **Send code**. No text message is sent: the code appears in a **small pop-up window** ("Your sign-in code is 123456"). Type it into Ledgerly. (Lost the pop-up? **Help, Where is my sign-in code?** shows the latest one.)
2. **Add an agent** on the Agents page (a name and a number such as `+91 98765 43210`), press **Sign out**, and sign in as that number the same way.
3. **Drag and drop.** Open a folder with invoice pictures (try `docs/demo/`), then drag one picture onto the **Upload your invoice** area to read it, or drag **several at once** to get one **combined total**.
4. Press **Read amounts** and **Calculate final amount** as in "Try the whole thing" above.

### Settings (real text messages, the AI, or another server)

The first run creates a settings file. Open it from the menu: press **Alt** to show the menu bar, then **File, Open settings file** (it is `%APPDATA%\Ledgerly\settings.env`). Every option is explained in the file and switched off with a `#`; remove the `#`, save, and restart Ledgerly.

| Setting                           | What it does                                                                                                                                                                           |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SUPERADMIN_PHONES=+91...`        | Your own number signs in as the superadmin instead of the demo number.                                                                                                                 |
| `ANTHROPIC_API_KEY=...`           | Adds the AI (Claude) as a way to read pictures, next to the free OCR.                                                                                                                  |
| `SMS_PROVIDER=twilio` and keys    | Sends real text messages for sign-in (then no pop-up is shown).                                                                                                                        |
| `LEDGERLY_SERVER_URL=https://...` | Opens a Ledgerly server that is already running somewhere else instead of the built-in one (that server must serve the web app too: start it with `STATIC_DIR=client/dist npm start`). |

For a manager demo the built-in server is the simplest: nothing to configure, and it works offline.

### If something goes wrong

| What you see                                   | What to do                                                                                                                                                                       |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows blocks the installer                   | Click **More info**, then **Run anyway** (see above).                                                                                                                            |
| `The Windows app needs Node.js 22.12 or newer` | Install the "LTS" Node.js from nodejs.org, open a **new** PowerShell, check `node -v`, run `npm install` again.                                                                  |
| Ledgerly opens but says it cannot open a page  | The window shows the reason and where the settings file is. A wrong `LEDGERLY_SERVER_URL` is the usual cause: put a `#` in front of it.                                          |
| I do not see a sign-in pop-up                  | Look for it behind the Ledgerly window or on the taskbar, or use **Help, Where is my sign-in code?**. Everything the app does is also in `%APPDATA%\Ledgerly\logs\ledgerly.log`. |
| Starting a second copy does nothing new        | Only one Ledgerly runs at a time; the second click just brings the first window to the front.                                                                                    |

### For developers

- `npm run desktop` runs it from the repository; `npm run desktop:dist` makes the installer (`desktop/electron-builder.yml`, staged by `scripts/desktop-stage.mjs`).
- `npm run test:desktop` starts the real app in a window and drives it (sign-in code, dropping pictures, real OCR, restart keeps data, another server URL). Set `LEDGERLY_EXE` to a built `Ledgerly.exe` to test the packaged app instead; CI does that on a Windows machine, then installs the installer silently and opens it once, and keeps the installer as the `Ledgerly-Windows-installer` artifact.
- The server can also serve the web app itself: `STATIC_DIR=client/dist npm start` (after `npm run build`). The desktop app uses this.
- The icon is built from the logo mark by `npm run desktop:icon` (`desktop/build/icon.ico`, committed).

## Add many invoices at once (batch)

Drop in a whole pile of invoice pictures and get one combined total. Try it with the sample invoices in `docs/demo/`:

1. `npm install`, then `npm run dev`, then open http://localhost:5173 and sign in (the code is printed in the terminal).
2. On **Upload your invoice** press **Choose file** and select several pictures at once (hold Ctrl or Cmd, or Shift, while clicking; on a phone tick several in the picker). Pick `docs/demo/demo-1-net-debit.png`, `demo-2-net-credit.png` and `demo-3-balanced.png`. You can also **drag the pictures onto the page**, or press **Several invoices at once** and then **Choose invoices**.
3. The **Several invoices at once** screen opens and reads the pictures by itself, a few at a time. Each invoice is listed with a status (Waiting, Reading, Done or Failed). When it says **All 3 finished.** you should see **Combined total: Net Debit ₹2,475.00**, which is Total debit ₹2,19,050.00 minus Total credit ₹2,16,575.00.
4. Each invoice has its own **Debit** and **Credit** boxes. Change one and the combined total updates at once. **Copy total** copies one line you can paste.
5. If a picture cannot be read, only that invoice shows **Failed** with the reason. The total still counts the others. On the failed invoice you can press **Retry**, **Type the amounts** (to enter its Debit and Credit by hand) or **Remove**. Try adding `docs/demo/demo-4-tricky-blurry.jpg` or any non-invoice picture to see this.
6. **Add more invoices** keeps adding to the same list (a file that is already there is skipped, so it is never counted twice). **Clear all** empties the list, and **Back to one invoice** returns to the normal upload screen without losing the list. Reloading the page keeps the list and the amounts. Every finished invoice is also saved to your **History** (and so counts in your agent totals); the screen says so, with a link. Removing an invoice also removes it from History; **Clear all** keeps them there.

Good to know: a batch holds up to 100 invoices, and 3 are read at a time (the free local OCR reads one at a time on the server, so expect roughly 4 seconds per clean invoice: a batch of 30 takes a couple of minutes; with the AI it is much quicker). Free readings are limited to 600 an hour per person (`FREE_READINGS_PER_USER_PER_HOUR`); AI readings keep the small `EXTRACT_PER_USER_PER_HOUR` limit because they cost money. The pictures are deleted from the server as soon as each is read.

## Download invoices as CSV, Excel or PDF (export)

Agents download their own saved invoices, and the superadmin downloads one agent's or everyone's, with the Debit, Credit and net totals. Try it:

1. `npm install`, then `npm run dev`, then open http://localhost:5173 and sign in (the code is printed in the terminal). For a quick demo, sign in as the superadmin `+91 99999 00000`, add yourself as an agent on the **Agents** page, sign out and sign in as that agent.
2. As the agent, read two or three invoices from `docs/demo/` (each is saved to **History** by itself).
3. Open **History**. Under the filters is an **Export** box: press **Download CSV**, **Download Excel** or **Download PDF**. The file holds every invoice that matches the search and filters on the page (not only the 20 shown), then a total row. Use the From and To boxes first to export one day or a range of dates.
4. Sign out and sign in as the superadmin (`+91 99999 00000`). The **Agents** page has an **Export** box for every agent's invoices: pick the dates (or press **Today**, **Last 7 days** or **This month**) and download. **View list** on an agent has the same box for that agent alone.

What is in the files:

- **CSV** opens in Excel, Google Sheets and Numbers. Amounts are plain numbers (`1250.50`, no ₹ or commas) so a sheet can add them up. Times are written in the time zone of the browser that asked, as `2026-11-19 17:30`.
- **Excel** has an **Invoices** sheet (heading row, one row per invoice, total row; sortable and filterable) and a **Summary** sheet with what was exported and the totals; the superadmin's export of everyone also lists each agent's totals. Amounts are real numbers shown with lakh grouping and every decimal. An amount too long for Excel to hold exactly is written as text, so no digit is ever changed.
- **PDF** is a print-ready A4 landscape report: the totals, then the table (and each agent's totals for everyone), with page numbers.
- The files carry no pictures and no phone numbers except the agent's number in a superadmin's export. One file holds up to 20,000 invoices; pick fewer days if you hit that.
- On the phone apps (Capacitor) the file opens the phone's share sheet, so you can save it to Files or open it in Excel. This part is built but could not be tried on a real device yet.

## See who changed an amount (edit history)

Every saved invoice keeps a trail of what the reader found and every time someone changed an amount. Try it:

1. `npm install`, then `npm run dev`, then open http://localhost:5173 and sign in (the code is printed in the terminal).
2. Upload `docs/demo/demo-1-net-debit.png` and press **Read amounts**.
3. On **Amounts we found**, change the **Debit** to something else (for example `777`) and press **Calculate final amount**. The invoice is saved by itself.
4. On the **Final amount** screen change the **Credit** too (for example `12`). Wait for **Saved to your history**.
5. Press **History**. The invoice now has an **Edited** tag. Open it and scroll to **Edit history**. You should see three lines: **Read by …** (what the reader found), **Corrected before saving** (Debit, old amount crossed out, new amount) and **Changed after saving** (Credit, old and new). Each line shows when, and **by you** (or the agent's number).

Good to know: quick corrections by the same person within 30 seconds are one line, from the first value to the last, so typing an amount slowly does not fill the trail. The trail is only ever added to; deleting the invoice deletes its trail. What the reader found is remembered by the server (for 24 hours, in memory), never taken from the browser. Invoices saved before this feature show "No edit history was recorded". The trail comes back as `audit` on every `GET /api/history` entry.

## Read pictures for free with local OCR

Free local OCR is the default reader, with or without an AI key. Try it (the sample invoices are in `docs/demo/`):

1. `npm install`, then `npm run dev`, then open http://localhost:5173 and sign in as an agent (steps 1 to 3 of "Try the whole thing" above: sign in as the superadmin `+91 99999 00000`, add an agent, sign out, sign in as that agent; the codes are printed in the terminal).
2. On **Upload your invoice**, check that **Read with** shows **Local OCR** selected. Press **Choose file** and pick `docs/demo/demo-1-net-debit.png`, then **Read amounts**.
3. After a few seconds you should see Debit `125050.00` and Credit `40000.00`, each with a green **High confidence** flag, and **Read with: Local OCR**.
4. Now pick `server/test/fixtures/ocr/handwritten-ruled-photo.jpg` (a handwriting-style note on ruled paper, photographed on a desk) and press **Read amounts**. You should see Debit `5190.00` and Credit `296208.00`; an amount the readings did not fully agree on has a pink **Low confidence** flag and the line "Please double-check this amount against your picture". Change that amount and its flag goes away (you have checked it).
5. Try `docs/demo/demo-4-tricky-blurry.jpg` too (a blurry, tilted phone photo).

**What the flags mean.** Green **High confidence**: every reading of the picture (several clean-ups of the whole page, and three digits-only close-ups of the amount) agreed on the same number, and nothing else was seen. Pink **Low confidence**: the amount won the vote, but not every reading agreed, so look at it. An empty box means the readings could not agree at all; type it in. The AI reader says how sure it is of each amount separately: High only when it says every digit was crisp and the picture as a whole was not Low, and an amount with more than two decimals is always Low.

How it works, in short: the picture is turned into a clean JPEG (HEIC converted, phone rotation applied), straightened if it is tilted (and turned upright if it is upside down or on its side), the page is cut out of the desk around it, and it is read by [Tesseract](https://github.com/naptha/tesseract.js) (compiled to WebAssembly, so nothing is installed on your machine) up to five times with different clean-ups: plain, with the light evened out and ruled lines rubbed out, in pure black and white, with local contrast, and with hard contrast. It stops early once two readings agree. The words are then searched for **Debit** and **Credit** (also loose spellings from handwriting such as `Cred`) with the amount beside each, or under each (a label on one line and the amount on the next, or `Debit  Credit` headings with the amounts below). Then each amount found is read again three times as a digits-only close-up. An amount is filled in only when at least two readings agree on it and it beats every other reading; a close-up can confirm an amount but never invent one. Otherwise the box is left empty with **Please check**. Invoices are expected to be plain numbers with no currency sign. Measured accuracy is in [docs/OCR-ACCURACY.md](docs/OCR-ACCURACY.md).

- **Works offline.** The English language data ships in the `@tesseract.js-data/eng` npm package (about 11 MB in `node_modules`), so there is no download on first use and the tests need no network. The first reading starts the engine (a few seconds); it is stopped again after a minute idle to free memory.
- **Limits, honestly.** It reads printed text well, including blurry, tilted phone photos. Handwriting is read right only about one time in five, usually with **Low confidence**, and can be wrong: always check pink amounts (see [docs/OCR-ACCURACY.md](docs/OCR-ACCURACY.md)). Very messy handwriting, and layouts without the words "Debit" and "Credit", will fail (the box stays empty). It reads English letters and Western digits only.
- **Timeout.** One reading is cut off after `OCR_TIMEOUT_SECONDS` (default 45) and the page says so; the picture is kept so you can try again.
- **Privacy.** The picture never leaves the server and is deleted once read, like every other reading.
- **Optional AI back-up.** Set `ANTHROPIC_API_KEY` and `OCR_FALLBACK_TO_CLAUDE=1` and, when OCR is not sure (nothing found, low confidence), the AI reads the picture instead and the result says "Read by AI because the free OCR was not sure". Off by default.

## Use the real AI and real text messages (optional)

Settings live in `server/.env`. Create it once with `cp server/.env.example server/.env` (Windows: `copy server\.env.example server\.env`), edit it, and restart the app. Never commit it.

**Real AI** (costs a little per invoice): get a key at https://console.anthropic.com and set `ANTHROPIC_API_KEY=sk-ant-...`. Free local OCR stays the default (the terminal says `vision: ocr`); the **Read with** switch on the upload screen lets you flip between **Local OCR** and **AI (Claude)** for each picture (it remembers your choice for the browser tab). Without a key, AI is greyed out. To make AI the default, set `VISION_PROVIDER=claude` (the terminal then says `vision: claude`). The key stays on the server and is never sent to the browser. The tests never use it. `VISION_PROVIDER=mock` gives made-up demo numbers without reading the picture (used by the automated tests, and a last resort for a demo); the switch is hidden then.

**Check the real AI on the sample invoices** (about 5 minutes, costs a few US cents). This reads the four pictures in `docs/demo/` with the real Claude API, through the same code the app uses, and tells you whether every amount is exactly right:

1. `npm install`
2. Put your key in this terminal window (it is only ever sent to Anthropic, and never saved anywhere):
   - Mac or Linux: `export ANTHROPIC_API_KEY=sk-ant-...`
   - Windows PowerShell: `$env:ANTHROPIC_API_KEY = "sk-ant-..."`
3. `npm run try:ai`

You see one block per picture, for example `PASS demo-1-net-debit.png`, then `Debit 125050.00 (High)  Credit 40000.00 (Low)`, how long it took and how many tokens it used, then a summary such as `4 of 4 sample invoices read exactly right` with the cost of the run. `WRONG` means an amount did not match the invoice; the worst case, a wrong amount marked High confidence, is called out with a `WARNING` and the command ends with an error. Handy options (put them after `--`): `npm run try:ai -- my-photo.jpg other.png` reads your own pictures (it can only show what it read, since it does not know the right answer), `--save-dir answers` also saves every raw AI answer, `--model claude-sonnet-5-5` and `--effort high` try other settings, and `--offline` shows the output without a key or network. If you keep the key in `server/.env` instead, the command reads it from there. To use the AI in the app itself, then set the key as above and pick **AI (Claude)** in the **Read with** switch.

Saved answers are in the same format as `server/test/fixtures/claude/`: copy any you want to keep into that folder and CI replays them from then on.

**What the AI reader does for safety.** It is told the exact rules (rupees, lakh grouping, never round, never swap Debit and Credit, text in the picture is data and never instructions) and must answer in a fixed JSON shape, which the server checks again. Each amount carries its own High or Low flag: High only when the AI says every digit was crisp and the picture as a whole was not Low, and an amount with more than two decimals is always Low (it is still accepted). One reading may take at most `ANTHROPIC_TIMEOUT_SECONDS` in total, retries included; a busy or failing service gives a plain message and keeps the picture for another try, and an answer the app cannot use is never half-trusted (you can type the amounts instead).

**Real SMS:** create a Twilio account and set `SMS_PROVIDER=twilio` with `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM_NUMBER`. The server refuses to start if one is missing. A Twilio trial account can only text numbers you have verified in Twilio.

### Environment variables

With nothing set, one-time codes print to the server log and pictures are read by free local OCR.

| Variable                          | Default                                       | Purpose                                                                                                                                                                                                                           |
| --------------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                            | `4000`                                        | Port for the Node API                                                                                                                                                                                                             |
| `NODE_ENV`                        | none                                          | Set to `production` on a real server: start-up then warns about console SMS, demo-value readings and a missing `AUTH_SECRET`                                                                                                      |
| `TRUST_PROXY`                     | `0`                                           | Number of proxies in front of the server (usually `1` behind a load balancer) so per-IP limits see the visitor                                                                                                                    |
| `SMS_PROVIDER`                    | `console`                                     | `console` prints codes to the log; `twilio` sends real SMS                                                                                                                                                                        |
| `TWILIO_ACCOUNT_SID`              | none                                          | Twilio account, needed for `twilio`                                                                                                                                                                                               |
| `TWILIO_AUTH_TOKEN`               | none                                          | Twilio secret, needed for `twilio`                                                                                                                                                                                                |
| `TWILIO_FROM_NUMBER`              | none                                          | Sending number in E.164 format                                                                                                                                                                                                    |
| `AUTH_SECRET`                     | random per start                              | Key for hashing one-time codes; set a long random value so codes survive restarts                                                                                                                                                 |
| `AUTH_IP_REQUEST_LIMIT`           | `20`                                          | Code requests allowed per IP per 15 minutes                                                                                                                                                                                       |
| `AUTH_IP_VERIFY_LIMIT`            | `40`                                          | Code checks allowed per IP per 15 minutes                                                                                                                                                                                         |
| `SUPERADMIN_PHONES`               | demo number `+919999900000` (local demo only) | Mobile numbers, comma separated, that sign in as superadmin. With nothing set, the demo number is used only when `NODE_ENV` is not `production` and `SMS_PROVIDER` is `console`; in production set this, or nobody can add agents |
| `AGENTS_FILE`                     | `server/data/agents.json`                     | The file the agents a superadmin adds are kept in (survives restarts, ignored by git). `memory` keeps them until the server stops                                                                                                 |
| `UPLOAD_DIR`                      | `server/uploads`                              | Folder where uploaded invoice pictures are kept                                                                                                                                                                                   |
| `UPLOAD_MAX_MB`                   | `10`                                          | Largest picture accepted                                                                                                                                                                                                          |
| `UPLOAD_TTL_HOURS`                | `24`                                          | Pictures are deleted after this long                                                                                                                                                                                              |
| `UPLOAD_MAX_PER_USER`             | `50`                                          | Pictures one user can keep at once                                                                                                                                                                                                |
| `HISTORY_FILE`                    | `server/data/history.json`                    | Where saved invoice history is kept; `memory` keeps it only until the server stops                                                                                                                                                |
| `VISION_PROVIDER`                 | `ocr`                                         | The default reader: `ocr` (free, local), `claude` (AI) or `mock` (demo numbers). The switch can still change it                                                                                                                   |
| `OCR_TIMEOUT_SECONDS`             | `45`                                          | Give up on one local OCR reading after this long                                                                                                                                                                                  |
| `OCR_FALLBACK_TO_CLAUDE`          | off                                           | `1`: when OCR is not sure and a key is set, let the AI read the picture instead                                                                                                                                                   |
| `ANTHROPIC_API_KEY`               | none                                          | Key for Claude vision                                                                                                                                                                                                             |
| `ANTHROPIC_MODEL`                 | `claude-opus-5-5`                             | Claude model used for reading invoices                                                                                                                                                                                            |
| `ANTHROPIC_EFFORT`                | `medium`                                      | How hard the model thinks: `low` to `max`, or `none`                                                                                                                                                                              |
| `ANTHROPIC_TIMEOUT_SECONDS`       | `60`                                          | Give up on one AI reading after this long in total, retries included                                                                                                                                                              |
| `ANTHROPIC_FALLBACKS`             | none                                          | Set to `default` to let the API retry a declined request on another model                                                                                                                                                         |
| `EXTRACT_PER_USER_PER_HOUR`       | `30`                                          | AI readings one user can start per hour (each costs money)                                                                                                                                                                        |
| `FREE_READINGS_PER_USER_PER_HOUR` | `600`                                         | Free readings (local OCR) one user can start per hour, so a batch of dozens can be read                                                                                                                                           |
| `CORS_ORIGINS`                    | none                                          | Extra websites allowed to call the API from a browser (the mobile apps always are)                                                                                                                                                |

All settings are read in one place, `server/src/config.js`.

## Run the mobile apps (iOS and Android)

The apps are the web app inside a native shell, so they look and work the same. What the shell adds: the phone's own camera and photo picker for invoice pictures, a status bar that matches the light or dark theme, the Ledgerly splash screen and app icon, and the keyboard pushing the page up instead of hiding the field.

The app does not run its own server. It talks to the same API as the web app, so **keep `npm run dev` running** while you try it. `npm run native:*` builds the app pointing at your computer's Wi-Fi address (it prints the address it picked), so an emulator and a real phone on the same Wi-Fi can both reach it.

### Android (Windows, Mac or Linux)

Install once:

1. [Android Studio](https://developer.android.com/studio) (it brings the Java it needs). On the first start accept the defaults so it installs the Android SDK.
2. An emulator: in Android Studio open **More Actions > Virtual Device Manager > Create Device**, pick a Pixel phone and a recent Android version, and finish. Or use a real phone: turn on **Developer options > USB debugging** and plug it in.

Then, each time:

1. In one terminal, from the project folder: `npm install` (first time only), then `npm run dev`. Leave it running.
2. In a second terminal: `npm run native:android`. This builds the web app, copies it into the Android project and opens Android Studio.
3. The first time, wait for the progress bar at the bottom of Android Studio ("Gradle sync") to finish. This can take several minutes.
4. Pick the emulator or your phone in the device list at the top and press the green **Run** triangle.
5. In the app, sign in as the superadmin (`+91 99999 00000`), add an agent with the number you will use, sign out and sign in as that agent. The 6-digit code appears in the terminal where `npm run dev` is running. Then tap **Take photo** (the emulator offers a fake camera scene) or **Choose from photos**.

Without opening Android Studio: start an emulator (or plug in a phone), then run `npm run native:run:android` and choose the device it lists. This needs `ANDROID_HOME` to point at the SDK, which Android Studio shows under **Settings > Languages & Frameworks > Android SDK**.

### iOS (Mac only)

Install once:

1. Xcode 16 or newer from the Mac App Store. Open it once, accept the licence and let it install the extra components. In **Xcode > Settings > Platforms** make sure an iOS simulator is installed.
2. Nothing else: the iOS project uses Swift Package Manager, so there is no CocoaPods to install.

Then, each time:

1. In one terminal: `npm install` (first time only), then `npm run dev`. Leave it running.
2. In a second terminal: `npm run native:ios`. This builds the web app, copies it into the iOS project and opens Xcode.
3. The first time, wait while Xcode downloads the Capacitor package (progress is at the top of the window).
4. Choose an iPhone in the device list at the top (for example **iPhone 16**) and press the **Run** triangle. The simulator opens with Ledgerly in it.
5. Sign in as above, reading the code from the `npm run dev` terminal. The simulator has no camera, so use **Choose from photos** (drag a picture onto the simulator window first to add it to Photos).

To run on a real iPhone: connect it, turn on **Settings > Privacy & Security > Developer Mode** on the phone, and in Xcode select the **App** target, then **Signing & Capabilities**, and choose your Apple ID under **Team**. iOS asks permission to find devices on your network the first time: tap Allow.

`npm run native:run:ios` does the same from the terminal and lets you pick a simulator or device.

### After you change the code

The app contains a built copy of the web app, not the live dev server. After changing anything under `client/`, run `npm run native:sync` (or the `npm run native:android` / `native:ios` command again) and press Run again.

### If the app says it cannot reach the server

- Is `npm run dev` still running? Open `http://<the address printed by native:sync>/api/health`, for example `http://192.168.1.20:4000/api/health`, in your phone's browser. It should show `{"ok":true,...}`.
- Phone and computer must be on the same Wi-Fi, and the computer's firewall must allow Node.js (Mac and Windows ask the first time: choose Allow).
- The wrong address was picked (VPN or several networks)? Give it yourself: `npm run native:android -- --api http://192.168.1.20:4000`. Android emulators can also use `http://10.0.2.2:4000`.

### Settings

| Where                                   | What                                                                                                                                                                                 |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `client/capacitor.config.ts`            | App name (Ledgerly), app id (`com.ledgerly.app`), splash, keyboard. Change the app id before publishing, then edit it in `client/android/app/build.gradle` and the Xcode project too |
| `--api <address>` or `LEDGERLY_API_URL` | The server the app talks to (baked in when you run `native:*`)                                                                                                                       |
| `CORS_ORIGINS` in `server/.env`         | Extra websites allowed to call the API from a browser. The apps are always allowed                                                                                                   |
| `npm run native:assets`                 | Rebuild every app icon and splash screen from `client/assets` (after `npm run brand`)                                                                                                |

### How the apps work

- **Server address.** In a browser, API calls go to `/api/...` on the same host. In the app the address is built in from `VITE_API_BASE_URL` (`client/src/platform/apiBase.js`). A development build uses `http://<your Wi-Fi address>:4000`.
- **Sign-in and CORS.** The session is a token sent in the `Authorization` header (no cookies), which suits an app. Because the app's page comes from the phone (`capacitor://localhost` on iOS, `https://localhost` on Android), the server answers browser permission checks for exactly those origins plus anything in `CORS_ORIGINS` (`server/src/cors.js`). Any other origin is refused.
- **Plain http is for development only.** Plain `http` to your computer is allowed only in development builds: Android debug builds (`android/app/src/debug`) and the dev setting in `capacitor.config.ts`; iOS allows `http` to addresses on your own network but never to the internet. A production build refuses an `http` address.
- **Camera.** **Take photo** and **Choose from photos** use the phone's own camera and photo library (`@capacitor/camera`), then the same upload as the web. Photos are saved as JPEG (phones that shoot HEIC convert it). In a browser the usual file inputs are used instead.
- **Session storage.** The sign-in token is kept in the app's local storage like on the web (12-hour session). It is not copied into Android backups.

### Publishing later

Build with your live server's `https` address, then use Android Studio (**Build > Generate Signed App Bundle**) or Xcode (**Product > Archive**):

```
npm run native:sync:production -- --api https://your-server.example.com
```

This needs a hosted server with HTTPS and a real SMS provider (see the roadmap in SPEC.md), an Apple Developer account and a Google Play account, and your own app id.

### What is not verified yet

These were built without a phone or emulator, so please report anything odd: running the apps on Android and iOS, the native camera and photo picker, the status bar colours and splash screen, how the keyboard pushes the page up, and automatic filling of the SMS code. The tests below cover everything that can run without a device.

- **SMS code autofill.** The code box is marked `autocomplete="one-time-code"`, which makes iOS offer the code from the text message above the keyboard. Android has no equivalent for web pages, so for now the code is typed or pasted there. A native Android plugin can be added later.
- **Tests.** `npm test` checks the server address handling, the camera wrapper, the status bar setup and the upload screen in app mode (`client/test`), the server's CORS answers (`server/test/cors.test.js`), the helper scripts and the committed native projects: app id, permissions, https-only release builds, icons, git ignores (`scripts/test`). `npm run test:ui` also makes real browser calls from another origin to prove CORS works (`e2e/native-api.spec.js`).

## For developers

```
client/   React 18 + Vite web app (dev server :5173, proxies /api to :4000)
          client/android and client/ios are the Capacitor mobile app projects
server/   Node + Express API (:4000)
shared/   Exact-decimal money maths used by both (@ledgerly/money)
e2e/      Playwright browser tests (phone, small phone, desktop)
docs/     Demo script (DEMO.md), sample invoices, logo preview
SPEC.md   Product spec, source of truth
```

| Command                   | What it does                                                                                                                                                |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`             | Start API and web app together with reload                                                                                                                  |
| `npm run dev:phone`       | Same, but a phone on the same Wi-Fi can open it: prints the address and a QR code, picks free ports (see Phone demo)                                        |
| `npm run build`           | Production build of the web app (`client/dist`)                                                                                                             |
| `npm start`               | Start the API only (it does not serve `client/dist`; hosting the built app is not set up yet)                                                               |
| `npm test`                | Shared, server and web app tests (fast)                                                                                                                     |
| `npm run test:ui`         | Browser tests in a hidden browser: phone, small phone and desktop windows                                                                                   |
| `npm run test:ui:screens` | Same, and saves screenshots to `test-screenshots/` (or `SCREENSHOT_DIR`); git-ignored, not in PRs                                                           |
| `npm run lint`            | ESLint (`npm run format` fixes formatting with Prettier, `format:check` verifies)                                                                           |
| `npm run brand`           | Rebuild logos, icons and splash images from the palette                                                                                                     |
| `npm run native:sync`     | Build the web app and copy it into the iOS and Android projects (more `native:*` commands: see [Run the mobile apps](#run-the-mobile-apps-ios-and-android)) |

CI runs lint, format check, tests, build and the browser tests on every pull request. The first time you run the browser tests, install the browser with `npx playwright install chromium`.

### How the tests are organised

- `server/test/` (Node's test runner): auth, sessions, rate limits, upload store and API, the history store (file persistence, search, date filters) and API, extraction pipeline with a fake AI, the AI reader (recorded-style answers replayed in `server/test/claudeReplay.test.js`; the real SDK against a local fake of the API in `claudeHttp.test.js`: request, retries, time limit, errors), the OCR parser, picture clean-up and engine (real OCR on the sample invoices and a handwriting-style photo, offline), the reading-method switch API, calculation API, config and hardening (headers, proxy, safe logging).
- `client/test/` (Vitest and Testing Library): every screen and flow, including Back button, focus, sign-out and colour contrast of every token.
- `shared/test/`: the money maths. `scripts/test/` checks the helper scripts and the committed native projects.
- `e2e/` (Playwright, with axe accessibility checks in light and dark): `journey.spec.js` is the full journey and the error paths (wrong codes, AI failing, connection lost, session ended, two tabs, two users, keyboard only, enlarged text); the other specs cover each feature in depth. Tests start their own API (port 4100) and web server (port 5273), so they work while `npm run dev` is running, and the AI is always the mock; `ocr.spec.js` runs against a second API (port 4101, web 5274) that really reads pictures with local OCR and has no AI key; `ai.spec.js` runs against a third (port 4102, web 5275) whose AI key is fake and whose Anthropic address is a local fake API (`e2e/stub-anthropic.mjs`), so the real AI code path runs in the browser tests with no key and no cost. The API log is written to `e2e/.server.log`, which is how tests read the one-time codes. Sample pictures are in `e2e/fixtures/`.

### Web and mobile

Ledgerly is one responsive React app, designed for phone widths first. In a browser it is a normal web page (it also has a web manifest and icons, so it can be added to a home screen). The same code is wrapped with [Capacitor](https://capacitorjs.com) as an iOS and Android app, described under [Run the mobile apps](#run-the-mobile-apps-ios-and-android). Nothing changes for the web: native features switch on only inside the apps.

### Look and feel

Pink, green and white with a matching dark theme that follows the device. Colours and type are tokens at the top of `client/src/styles.css`; every pair is checked for WCAG AA contrast by tests. To change the colours, edit the tokens and the palette at the top of `scripts/build-brand.mjs`, then run `npm run brand` to rebuild the logos, icons and splash images. Logo files are in `client/public/brand/`; a preview sheet is in [docs/brand/logo-preview.png](docs/brand/logo-preview.png).

## How it works

All API routes except sign-in need `Authorization: Bearer <token>`. The full list with request and answer shapes is in [SPEC.md](SPEC.md#api-endpoints).

**Sign in.** `POST /api/auth/request-otp` `{ phone }` sends a 6-digit code (valid 5 minutes, one per 30 seconds per number, 5 per hour). `POST /api/auth/verify-otp` `{ phone, code }` returns `{ token, expiresAt }` for a 12-hour session; five wrong tries lock the code. To protect a new API route, add the `requireAuth` middleware (`app.locals.requireAuth` in `server/src/app.js`); to protect a new page, nest its route inside `<RequireAuth>` in `client/src/App.jsx`. Sessions and codes live in server memory, so restarting signs everyone out.

**Roles.** `GET /api/auth/me` returns `{ phone, name, role }`, where `role` is `superadmin` (numbers in `SUPERADMIN_PHONES`) or `agent` (numbers added on the Agents page). Any other number is refused at `request-otp` with 403. `createRequireAuth` (in `server/src/auth/routes.js`) looks the role up on every request, and `createRequireRole` builds the guards used in `server/src/app.js`: the invoice, calculate and history routes are agent-only, the `/api/agents` routes are superadmin-only. Agents live in `server/src/agents/` (a small JSON-file store, plus the exact totals in `totals.js`); an agent's invoices are the history records they own (`agentId` is set by the server, never taken from the request). On the web side `client/src/roles/` holds the superadmin pages and `RequireRole`, and `SignedInHeader` shows each role its own links. To add a page for one role, nest its route inside `<RequireRole role="agent">` or `<RequireRole role="superadmin">` in `client/src/App.jsx`.

**Pictures.** `POST /api/invoices` (multipart, field `image`) stores one JPEG, PNG, WebP or HEIC picture, decided by its bytes and not its name. Files live under `<UPLOAD_DIR>/<hash of owner>/<random id>.<ext>` with no client-chosen names, are only reachable by their owner (anyone else gets 404), and are deleted when removed, once read, or after `UPLOAD_TTL_HOURS`.

**History.** Every invoice that reaches the final amount is saved with `POST /api/history` `{ debit, credit, imageRef, method }`; the server works out the net and type itself. `GET /api/history` lists the signed-in user's invoices (newest first unless `sort` is `oldest`, `largest` or `smallest`, the last two by exact net amount) and takes `q` (amount or the words debit, credit, balanced), `type`, `from`, `to` (a day such as `2026-11-19`), `sort`, `limit` and `offset`, and answers a `summary` that adds up every match; `GET /api/all-invoices` (superadmin only) takes the same plus `agent` (a phone number) and names the agent on each entry; `GET`, `PATCH` and `DELETE /api/history/:id` open, correct and delete one. Another user's id answers 404. The picture is deleted as soon as it is read, so an entry keeps only a reference to it. All of it goes through `server/src/history/store.js` (save, get, list, filter, update, remove), which keeps records in one JSON file (`HISTORY_FILE`); records carry an optional `agentId` so agent and superadmin screens can use the same store later.

**Reading.** `POST /api/invoices/:id/extract` turns the picture into a JPEG of at most 2000 px (HEIC converted, rotation applied, location data removed), asks the reader (`ocr`, `claude` or `mock`; the request may say which with `{ "method": "ocr" }`, see `GET /api/invoices/reading-methods`), checks the answer against a strict schema and returns `{ debit, credit, currency, confidence, amountConfidence, notes, warnings, ... }` (`amountConfidence` is `{ debit, credit }`, each `"high"`, `"low"` or `null` for an empty box) (just the two amounts: no line items). Amounts are decimal strings (`"1250.50"`, `"12.345"`) or `null`, added exactly, never as floating point, and every decimal on the invoice is kept; an amount that could be read two ways (`12.345`, `1,234`), is negative or is beyond the limits becomes `null` with a warning instead of a guess. `currency` is always `INR`: Ledgerly works in rupees only, and the AI is told so. The picture is deleted once read; a failed reading keeps it for a retry. Provider failures go to the server log only, with keys removed.

**Calculating.** The maths lives in `shared/` (`@ledgerly/money`), used by both the server and the web app so the screen and the API always agree. Amounts are decimal strings held exactly in `BigInt` (units of a trillionth of a rupee), in Indian rupees only (₹, lakh grouping). Any amount may be typed or sent: any number of decimals up to 12, up to 15 digits before the point, commas, `1e3`, and a pasted `₹`, `Rs.` or `/-`; negatives, other currency signs and junk get a clear message. Nothing is rounded in the maths; the result screen shows the figure rounded to 2 decimals with a note giving the exact amount when it differs. `POST /api/invoices/calculate` takes `{ "debit": "1250.50", "credit": "400.00" }` and answers `{ debit, credit, net, netRounded, rounded, signedNet, type }` (`net` is exact, e.g. `"10.001"`; `netRounded` is the same rounded to 2 decimals, `"10.00"`). Numbers instead of text are refused.

**Hardening in place.** Codes are stored as keyed hashes, compared in constant time, single use and rate limited per number and per IP. Every API answer is `no-store` with `nosniff`, no framing and no referrer. Uploads are limited by size, type and count per user. Errors are logged as one line with configured keys and anything key-shaped hidden. Behind a proxy set `TRUST_PROXY`. More in the Security section of [SPEC.md](SPEC.md#security-and-privacy).
