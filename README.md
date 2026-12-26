# Logging Off, Looking Back — survey website

An interactive, mobile-first research survey for *"From Digital Fatigue to Retro Consumption: The Mediating Role of Vicarious Nostalgia among Indian Gen Z."*

- **Frontend:** `index.html` + `style.css` + `script.js` — static, no build step, no frameworks.
- **Backend:** `Code.gs` — a Google Apps Script Web App that writes one row per respondent to a Google Sheet.

The frontend never talks to Google Sheets directly. It POSTs a JSON payload to the Apps Script Web App, which validates it and writes the row. This keeps your spreadsheet ID and any sharing permissions out of the public site entirely.

The survey takes about 1-2 minutes and collects age in whole years for later analysis. There are no age-based eligibility limits.

---

## 1. Create the Google Sheet + backend

1. Go to [sheets.google.com](https://sheets.google.com) and create a new blank spreadsheet. Name it something like `Retro Consumption Survey — Responses`.
2. In the sheet, open **Extensions → Apps Script**.
3. Delete the default `myFunction() {}` placeholder code, then paste in the full contents of `Code.gs` from this project.
4. Click **Save** (the floppy-disk icon), then **Deploy → New deployment**.
5. Click the gear icon next to "Select type" and choose **Web app**.
6. Configure the deployment:
   - **Description:** `survey-backend-v1` (anything you like)
   - **Execute as:** `Me` (your Google account)
   - **Who has access:** `Anyone` (this lets the public survey site submit responses; it does **not** grant anyone access to read the sheet itself)
7. Click **Deploy**. The first time, Google will ask you to authorize the script — approve it (it's your own script running under your own account).
8. Copy the **Web app URL** it gives you (it looks like `https://script.google.com/macros/s/XXXXXXXXXXXX/exec`). You'll need it in the next step.
9. The script automatically creates a `Responses` sheet tab with the correct header row the first time it receives a submission — you don't need to create columns by hand.

### Re-deploying after you edit `Code.gs`

Apps Script Web Apps are versioned. If you change `Code.gs` later, you must create a **new deployment version** (or use "Manage deployments → Edit → New version") for the live URL to pick up your changes — just saving the file is not enough.

---

## 2. Connect the frontend to the backend

Open `script.js` and find the `CONFIG` object near the top:

```js
const CONFIG = {
  ENDPOINT_URL: "PASTE_YOUR_GOOGLE_APPS_SCRIPT_WEB_APP_URL_HERE",
  ...
};
```

Replace the placeholder with the Web App URL you copied in step 1.8. Save the file.

**Security note:** this URL is visible to anyone who views your site's source — that's expected and fine. It only accepts `POST` requests shaped like a survey submission (validated server-side in `Code.gs`) and cannot be used to read, list, or export existing rows. It does **not** expose your spreadsheet ID, your Google account, or any credentials.

---

## 3. Host the frontend

Any static host works. Two easy options:

### Option A — GitHub Pages
1. Create a new GitHub repository and push `index.html`, `style.css`, and `script.js` to it (you don't need to upload `Code.gs` here — that lives in Apps Script, not on the web host).
2. In the repo, go to **Settings → Pages**, set **Source** to your main branch, root folder.
3. GitHub will give you a URL like `https://yourusername.github.io/your-repo/`.

### Option B — Netlify
1. Go to [app.netlify.com](https://app.netlify.com), and drag-and-drop the folder containing `index.html`, `style.css`, and `script.js` onto the "Deploy manually" area.
2. Netlify gives you a live URL immediately.

Either way, open the live URL and confirm the landing page loads.

---

## 4. Test before collecting real data

Walk through the **Testing Checklist** (see `TESTING_CHECKLIST.md`) end to end at least once, on both desktop and a phone, before sharing the link. In particular:

1. Submit one full test response.
2. Open your Google Sheet and confirm a new row appeared in the `Responses` tab with all columns filled in correctly.
3. Delete that test row before going live (so it doesn't pollute your real dataset).

---

## 5. Exporting data for analysis

Once responses start coming in:

- **Google Sheets → File → Download → Comma-separated values (.csv)** or **Microsoft Excel (.xlsx)** gives you an analysis-ready file.
- Every column is a single numeric, text, or 0/1 binary value (see `Google_Sheets_Schema.md`) — no merged cells, no multi-value cells — so it drops straight into SPSS, R, Python/pandas, or Excel.

---

## 6. Privacy & data-minimization notes

- The backend stores **no names, emails, phone numbers, or IP addresses**. The only identifier is a randomly generated `Response_ID` (a UUID), which cannot be traced back to a person.
- `Timestamp` is generated **server-side** (by Apps Script, at the moment the row is written) rather than trusted from the respondent's browser, so it can't be spoofed.
- The experimental condition (`Experimental_Condition` / `Scenario_ID`) is assigned client-side with `Math.random()` at the moment the respondent reaches the scenario screen, stored in that browser's `sessionStorage` only (so back/forward navigation or a refresh can't reassign it), and is never exposed in the UI or in any visible form element — a respondent cannot see or infer which condition they're in from the page itself.
- Partially completed surveys are **never** auto-submitted. A respondent who abandons the survey mid-way simply leaves no row in the sheet.

---

## 7. Known limitations (worth knowing about)

- **`Math.random()` randomization**, while genuinely unpredictable for this purpose, is not cryptographically secure. For a 2-condition behavioural experiment with no adversarial incentive to manipulate assignment, this is standard practice and is not a validity concern.
- **Duplicate-submission protection** is best-effort: the backend rejects a second submission carrying the same `Response_ID` (e.g., if a flaky connection caused the frontend to retry), but it cannot detect the same person completing the survey twice with two different browser sessions. If you need stricter one-response-per-person control, consider distributing single-use links or requiring sign-in — both are outside the scope of this anonymous, low-friction design.
- **`LockService`** serializes writes so concurrent submissions don't corrupt each other, but Apps Script Web Apps have Google-imposed execution quotas (fine for a class survey's expected volume; worth knowing if you expect a very large, bursty respondent pool).