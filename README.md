# Logging Off, Looking Back: Survey Website

This repository contains the participant-facing website and Google Apps Script backend for the study *From Digital Fatigue to Retro Consumption: The Mediating Role of Vicarious Nostalgia among Indian Gen Z*.

This guide is intended for both research collaborators who need to understand the instrument and technical collaborators who need to run, deploy, validate, or maintain the site.

## Project at a glance

| Topic | Current implementation |
| --- | --- |
| Participant-facing title | Logging Off, Looking Back |
| Estimated completion time | 1-2 minutes |
| Intended audience in the invitation | People based in India |
| Location verification | None. The site does not geolocate or independently verify residence. |
| Age question | Required whole-number response, collected for later analysis |
| Age eligibility rule | None. The site and backend apply no age minimum or maximum. |
| Questionnaire | 16 numbered questions presented in 11 screens |
| Scenario design | One of two notification-density scenarios, assigned at random in the browser |
| Frontend | Static HTML, CSS, and vanilla JavaScript |
| Backend | Google Apps Script Web App |
| Response storage | A Google Sheet tab named `Responses` |
| Build tooling | None required |

The research title and landing-page title serve different purposes. The landing page uses accessible participant-facing copy; the research title identifies the study topic for collaborators.

## Research overview

The questionnaire presents one of two imagined everyday digital experiences, then measures immediate digital fatigue, vicarious nostalgia, and interest in vintage or retro-inspired products. It also includes a manipulation check, an attention-check item, a product-interest checklist, and an overall retro-product-interest item.

The website implements a two-condition, between-participant scenario assignment:

| Scenario ID | Condition label in the sheet | Scenario summary |
| --- | --- | --- |
| `A` | `Treatment` | Frequent notifications, refreshing feeds, and repeated switching among apps |
| `B` | `Control` | A few notifications and checking content one item at a time when chosen |

The browser assigns a condition with `Math.random()` when the participant advances to the scenario screen. The assignment is stored in that browser tab's `sessionStorage` and is not deliberately reassigned when navigating backward or refreshing the page. This is a simple client-side random assignment, not blocked or stratified randomization. It does not guarantee exactly equal group sizes, and it is not protected against deliberate manipulation.

The study framing refers to Gen Z, but there is no age-based participation screen in the implementation. Age is asked in whole years and saved for later analysis. The site does not apply research exclusions based on age or the attention-check response.

## Participant experience

The questionnaire consists of 11 question screens, with some screens containing multiple numbered items:

1. **Consent, Q1:** A participant chooses whether to take part. Selecting No ends the survey without submitting a response.
2. **Age, Q2:** A required whole-number age response with no eligibility range.
3. **Device use, Q3:** A daily digital-device-use category.
4. **Scenario:** The participant reads scenario A or B. The text is selected randomly and remains stable for the session.
5. **Digital fatigue, Q4-Q6:** Three agreement ratings about mental exhaustion, difficulty concentrating, and tiredness of digital content.
6. **Vicarious nostalgia, Q7-Q9:** Three agreement ratings about thinking and feeling positively about eras before the participant was born.
7. **Attention check, Q10:** An instruction to select 4 on the 1 to 5 scale. The selected response is recorded, but selecting another value does not stop completion.
8. **Purchase intention, Q11-Q13:** Three agreement ratings about interest, intention, and likelihood of purchasing a retro-inspired product.
9. **Manipulation check, Q14:** An agreement rating about the amount of digital information and interruptions in the scenario.
10. **Product preferences, Q15:** A multiple-select checklist of retro product categories, including an exclusive None of the above option.
11. **Overall interest, Q16:** One agreement rating about general interest in retro products.

For the Likert items, 1 means Strongly disagree and 5 means Strongly agree. The interface requires a response to every displayed item. A **Previous** button is available on every question screen. From the consent screen it returns to the welcome page; from later screens it returns to the preceding question and preserves saved answers. Incomplete surveys are not submitted automatically.

After the final question, the participant submits the response and sees a separate completion or error screen based on the backend result.

The two contact names on the landing page reveal their email address and a copy button. Clicking elsewhere closes an open disclosure. After a successful copy, the disclosure closes after one second. If clipboard access is unavailable, the address stays visible so it can be copied manually.

## Repository contents

| File | Responsibility |
| --- | --- |
| [`index.html`](./index.html) | Landing page, consent information, screen containers, question wording, answer controls, and ordered question templates |
| [`style.css`](./style.css) | Color and typography system, layout, responsive breakpoints, focus states, touch targets, decorative elements, and reduced-motion behavior |
| [`script.js`](./script.js) | Template rendering, state persistence, input validation, condition assignment, response construction, email-copy controls, and submission |
| [`Code.gs`](./Code.gs) | Apps Script request parsing, server-side validation, spreadsheet setup, duplicate-ID handling, and row writes |
| [`README.md`](./README.md) | Research and technical documentation |

There is no package manifest, bundler, or compile step. The HTML loads the stylesheet and JavaScript directly. Google Fonts are requested from Google Fonts, with system-font fallbacks if those requests are unavailable.

## Technical data flow

1. The browser builds the ordered survey screens from `<template data-step>` elements in `index.html`.
2. Answer values, the current screen, the random condition, and a response UUID are held in JavaScript state and saved to `sessionStorage` under `loolb_survey_v7`.
3. On the final screen, `script.js` constructs a JSON object and sends it to the Apps Script Web App configured in `CONFIG.ENDPOINT_URL`.
4. The frontend sends the request with content type `text/plain;charset=utf-8` to avoid a CORS preflight. The Apps Script endpoint parses the body as JSON.
5. `Code.gs` validates the required fields and scale values, obtains a script lock, creates the header row only when the sheet is empty, checks the response UUID for duplicates, then appends a row.
6. The frontend shows the completion screen only after a successful response. Network or backend errors show an error screen and allow the participant to retry.

### Browser storage and incomplete surveys

`sessionStorage` is scoped to the browser tab and allows a participant to refresh or navigate without losing the current session. It is not the response database. A partial response is not sent to the sheet unless the participant completes and submits the survey.

The browser state can remain in that tab after submission so the completion state is not replayed. It is not encrypted by this application. Closing the tab or clearing site data removes the browser session data according to browser behavior.

### Server-side validation

The backend currently requires a response ID, consent, age, device-use response, scenario and condition values, and every required Likert response. It checks that:

- Consent is `Yes`.
- Age is a JSON number representing an integer. There is no age range check.
- The condition is `Treatment` or `Control`.
- The scenario ID is `A` or `B`.
- Each required Likert response is an integer from 1 through 5.
- The response ID is a string with at least 8 characters.

The backend does not require a particular age range, and it does not reject a response based on Q10. `Attention_Check_Passed` is calculated from Q10 when the row is written. The client interface enforces that at least one Q15 option is selected and makes None of the above exclusive; the backend does not independently validate all Q15 option combinations. Device-use values are required but are not checked against the frontend's known option codes. The condition and scenario fields are validated separately, but the backend does not verify that a particular condition label matches a particular scenario ID.

Only consented, completed records should reach the sheet through the normal interface. The public endpoint is not an identity or abuse-prevention service: it has no participant sign-in, CAPTCHA, or per-person rate limit. Server validation reduces malformed submissions but cannot prove who submitted a valid-looking payload.

## Google Sheets data dictionary

The `COLUMNS` array in `Code.gs` is the source of truth for the spreadsheet header order and row-write order. A new `Responses` tab receives these headers when its first submission is recorded. The existing Age column is retained in its historical position.

| Column | Stored value | Meaning |
| --- | --- | --- |
| `Response_ID` | String | Random UUID generated by the browser. Used to recognize retries of the same submission. |
| `Timestamp` | Date/time | Generated by Apps Script when the row is written. It is not the browser's client timestamp. |
| `Consent` | `Yes` | Only consented submissions are accepted by the backend. A No response is not sent. |
| `Age` | Integer | Whole-year response from Q2. No minimum or maximum is applied. |
| `Eligible` | Boolean | Written as true for completed responses. It is retained for compatibility and is not an age-screen outcome. |
| `Digital_Device_Usage` | Category code | Q3 response. See the code table below. |
| `Retro_Product_Interest_Q16` | Integer 1-5 | Q16 general interest in retro products. |
| `Experimental_Condition` | `Treatment` or `Control` | Human-readable condition corresponding to scenario A or B. |
| `Scenario_ID` | `A` or `B` | Identifier for the exact scenario shown. |
| `Manipulation_Check_Q14` | Integer 1-5 | Q14 rating of the scenario's digital information and interruptions. |
| `Digital_Fatigue_Q4` | Integer 1-5 | Q4 mental exhaustion. |
| `Digital_Fatigue_Q5` | Integer 1-5 | Q5 difficulty concentrating. |
| `Digital_Fatigue_Q6` | Integer 1-5 | Q6 tiredness of digital content. |
| `Vicarious_Nostalgia_Q7` | Integer 1-5 | Q7 thinking about eras before the respondent was born. |
| `Vicarious_Nostalgia_Q8` | Integer 1-5 | Q8 positive feelings about a time before the respondent was born. |
| `Vicarious_Nostalgia_Q9` | Integer 1-5 | Q9 imagining life in earlier generations. |
| `Purchase_Intention_Q11` | Integer 1-5 | Q11 interest in purchasing a retro-inspired product. |
| `Purchase_Intention_Q12` | Integer 1-5 | Q12 intention to buy one. |
| `Purchase_Intention_Q13` | Integer 1-5 | Q13 likelihood of buying one. |
| `Retro_Technology_Interest` | 0 or 1 | Q15 technology option selected indicator. |
| `Retro_Fashion_Interest` | 0 or 1 | Q15 fashion option selected indicator. |
| `Retro_Entertainment_Interest` | 0 or 1 | Q15 entertainment option selected indicator. |
| `Retro_Accessory_Interest` | 0 or 1 | Q15 accessories option selected indicator. |
| `Retro_Room_Decor_Interest` | 0 or 1 | Q15 room decor option selected indicator. |
| `None_Of_The_Above` | 0 or 1 | Q15 None of the above option selected indicator. |
| `Attention_Check_Q10` | Integer 1-5 | The participant's actual Q10 response. |
| `Attention_Check_Passed` | 0 or 1 | 1 when Q10 equals 4; otherwise 0. This flag does not control submission. |
| `Completion_Status` | `Completed` | Status assigned when a completed response is appended. |

Q3 device-use codes are:

| Code | Displayed choice |
| --- | --- |
| `lt_2h` | Under 2 hours |
| `2_4h` | 2 to under 4 |
| `4_6h` | 4 to under 6 |
| `6_8h` | 6 to under 8 |
| `gte_8h` | 8 or more |

Q15 is stored as separate 0/1 indicator columns rather than one multi-value cell. The browser interface makes None of the above exclusive with the other options. No composite scale scores, averages, exclusions, or missing-data imputations are calculated by the site.

### Existing sheet compatibility

`ensureHeaderRow` creates and freezes the header row only when the `Responses` sheet is empty. It does not change headers or data in an existing sheet. This avoids repeatedly renaming headings on later submissions.

Earlier versions attempted to rename historical question headers each time a response was submitted. Because some old and new question labels overlap, repeated submissions could shift header names while leaving response values in place. Before using the current version:

- If the `Responses` tab contains only disposable test entries, verify that first, then delete that tab. The next valid submission will create a fresh tab with headings in the current `COLUMNS` order.
- If the tab contains real participant data, do not delete it. Make a backup, retain every response row, and correct only the row 1 headings to match `COLUMNS` in `Code.gs`. The values are positionally written, so do not sort or move the response columns.
- After resetting or repairing the header row, submit at least two test entries and confirm that the heading row remains unchanged after both. Remove only the test rows afterward.

Before deploying any future schema change, back up the spreadsheet and verify that every header position still matches the row-write order in `COLUMNS`.

## Setup and deployment

### 1. Create and bind the Google Sheet

1. Create a Google Sheet for the study and open **Extensions → Apps Script**.
2. Replace the placeholder script with the full contents of `Code.gs`.
3. Save the project.
4. Choose **Deploy → New deployment**, select **Web app**, and configure it to execute as the sheet owner's Google account.
5. Set access to **Anyone** if anonymous public participation is intended. This allows the public to send submissions to the script. It does not grant spreadsheet read access; keep the sheet's sharing permissions restricted to the research team.
6. Complete Google's authorization flow and copy the generated Web App URL.
7. The script creates the `Responses` tab and headers on the first valid submission. No manual header entry is normally needed.

### 2. Configure the frontend endpoint

The current endpoint is configured in `CONFIG.ENDPOINT_URL` near the top of `script.js`. If a new Apps Script deployment is created, update the URL in that field. The URL is public by design and must not be treated as a secret.

Apps Script deployments are versioned. After changing `Code.gs`, use **Manage deployments → Edit → New version** or create a new deployment version. Saving the source file alone does not update the active Web App version. If the URL changes, update the frontend configuration as well.

### 3. Host the static site

Host `index.html`, `style.css`, and `script.js` together on any static HTTPS host, such as GitHub Pages or Netlify. `Code.gs` belongs in the Apps Script project and should not be uploaded to the public site host.

The Clipboard API used by the contact email buttons requires a secure browser context in many browsers. Use the HTTPS deployment or localhost when testing clipboard behavior. Opening the page directly as a local file may prevent clipboard access, although the email remains visible for manual copying.

#### Netlify badge

The "Powered by Netlify" badge may be injected by Netlify on the hosted site. It is not part of this repository, and the survey CSS does not attempt to select or hide Netlify-injected elements. If the badge obscures a survey control, open the site configuration in the Netlify dashboard and disable the site badge. The mobile survey layout also leaves extra scroll clearance after the navigation controls as a fallback, but disabling an overlapping host badge is the preferred fix.

## Testing and release checklist

Test the deployed frontend and backend before collecting real data:

### Participant flow

1. Open the landing page on a desktop browser and a phone.
2. Select No for consent. Confirm the survey terminates and no response row is created.
3. Select Yes and enter a whole number such as `0` or `150`. Confirm both continue without an age-based eligibility screen.
4. Select each device-use category in separate test runs if category coding needs confirmation.
5. Complete test runs that receive both scenario A and scenario B. Confirm the scenario does not change when navigating backward or refreshing within the same tab.
6. Leave a required question blank and confirm the UI asks for a response before advancing.
7. Choose an answer other than 4 for Q10 and confirm the survey still permits submission. Verify that the response is stored and `Attention_Check_Passed` is 0.
8. On Q15, select multiple categories, then test None of the above. Confirm the interface makes it exclusive and the sheet records the correct indicator columns.
9. Complete a full response and verify the success screen appears only after the backend accepts it.
10. Check the `Responses` row against the data dictionary and confirm the age, condition, scenario ID, scale responses, and Q15 indicators are in the expected columns.
11. Delete test rows before starting real data collection.

### Responsive and accessibility checks

Test at narrow phone widths, standard phone widths, tablet widths, desktop widths, and landscape orientation. The current CSS has breakpoints at 760, 480, 420, and 360 CSS pixels. Decorative floaties are hidden at widths up to 760px so they cannot cover the progress label or navigation; at widths up to 480px, additional bottom scroll clearance is reserved after the survey controls. Confirm there is no horizontal page scrolling, question text wraps, buttons remain usable, and the full page can scroll when the consent screen or question card is taller than the viewport. On Netlify, test with the site badge disabled, and if it must remain on, confirm that scrolling the navigation above it is possible. Also test keyboard navigation, visible focus indicators, reduced-motion settings, and browser zoom.

### Backend validation checks

When testing `Code.gs` directly or through a test deployment, verify that a normal completed payload is accepted and that malformed JSON, missing required values, non-consenting payloads, non-integer ages, unsupported condition or scenario labels, and Likert values outside 1 through 5 are rejected. Verify that any integer age is accepted, that a repeated `Response_ID` does not append a second row, and that an invalid or incomplete request does not create a response row.

Do not use real participant data for test submissions. Restrict sheet access and remove test records before collection.

## Data export and research analysis

Download data from **Google Sheets → File → Download** as CSV or Excel. The columns are simple scalar values: dates, strings, integers, booleans, or 0/1 indicators. The Q15 checklist is already represented as separate indicator columns, so it does not need to be split from a delimited cell.

The application stores individual item responses only. It does not calculate fatigue, nostalgia, or purchase-intention composites; assess internal consistency; reverse-score items; handle missing data; exclude participants; or run statistical tests. Determine scoring, reliability assessment, missing-data treatment, attention-check handling, age analysis, and exclusion rules in accordance with the approved research protocol and document them before analysis. In particular:

- The website does not automatically exclude any response based on age.
- Q10 is recorded and a pass flag is calculated, but neither answer changes eligibility or submission.
- Q14 is a participant-rated manipulation check. Its result is not used to discard responses by the application.
- The condition assignment is client-side and unstratified. Inspect condition counts and data quality before analysis.
- The invitation is aimed at people in India, but the website does not verify location.

The survey interface is not a substitute for institutional ethics review, an approved consent process, or a data-retention plan.

## Privacy, security, and operational limitations

- The response payload does not request a respondent's name, email address, or phone number. The contact names and email addresses on the landing page are the research contacts, not respondent fields.
- The sheet stores a random response UUID, server timestamp, consent value, age, and questionnaire answers. A random UUID is not itself a direct identifier, but timestamps and unusual response combinations can still create re-identification risk in small samples. Limit spreadsheet access to authorized researchers.
- The browser temporarily stores survey state and answers in `sessionStorage` so the participant can resume in the same tab. The application does not encrypt that browser storage.
- The Apps Script URL is visible in the frontend source. It does not expose the spreadsheet ID or provide a read endpoint, but anyone with the URL can attempt to submit a payload. There is no login, CAPTCHA, or rate limit.
- Duplicate protection only recognizes a repeated `Response_ID`. It cannot prevent one person from submitting multiple responses with different browser sessions or IDs.
- `Math.random()` is adequate only for a low-stakes, non-adversarial assignment process. It is not cryptographically secure and does not guarantee balanced allocation.
- Apps Script has execution and quota limits set by Google. For high-volume or bursty collection, confirm that these limits and the response workflow are appropriate.
- External Google Fonts improve visual consistency when available. System font fallbacks are used if the font service cannot be reached.

For changes to the questionnaire, condition wording, validation, payload fields, or sheet schema, update the relevant frontend and backend code together, revise this guide, and test the complete flow against a non-production sheet before collecting responses.
