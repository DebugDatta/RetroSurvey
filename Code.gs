/**
 * Logging Off, Looking Back — survey backend
 * Google Apps Script Web App that receives a JSON payload from the
 * frontend (script.js) and appends one validated row per respondent to
 * the bound Google Sheet.
 *
 * Deployment: Extensions → Apps Script in your Google Sheet, paste this
 * file as Code.gs, then Deploy → New deployment → Web app
 * (Execute as: Me · Who has access: Anyone with the link).
 * See README.md for the full walkthrough.
 */

const SHEET_NAME = "Responses";

// Column order == row write order. Keep this in sync with
// Google_Sheets_Schema.md if you ever change it.
const COLUMNS = [
  "Response_ID",
  "Timestamp",
  "Consent",
  "Age_Group",
  "Eligible",
  "Digital_Device_Usage",
  "Retro_Product_Interest_Baseline",
  "Experimental_Condition",
  "Scenario_ID",
  "Manipulation_Check_Q5",
  "Digital_Fatigue_Q6",
  "Digital_Fatigue_Q7",
  "Digital_Fatigue_Q8",
  "Vicarious_Nostalgia_Q9",
  "Vicarious_Nostalgia_Q10",
  "Vicarious_Nostalgia_Q11",
  "Purchase_Intention_Q12",
  "Purchase_Intention_Q13",
  "Purchase_Intention_Q14",
  "Retro_Technology_Interest",
  "Retro_Fashion_Interest",
  "Retro_Entertainment_Interest",
  "Retro_Accessory_Interest",
  "Retro_Room_Decor_Interest",
  "None_Of_The_Above",
  "Attention_Check_Q16",
  "Attention_Check_Passed",
  "Completion_Status",
];

// Required fields: a submission missing any of these is rejected outright.
const REQUIRED_FIELDS = [
  "response_id",
  "consent",
  "age_group",
  "digital_device_usage",
  "retro_product_interest_baseline",
  "experimental_condition",
  "scenario_id",
  "manipulation_check_q5",
  "digital_fatigue_q6",
  "digital_fatigue_q7",
  "digital_fatigue_q8",
  "vicarious_nostalgia_q9",
  "vicarious_nostalgia_q10",
  "vicarious_nostalgia_q11",
  "purchase_intention_q12",
  "purchase_intention_q13",
  "purchase_intention_q14",
  "attention_check_q16",
];

const LIKERT_FIELDS = [
  "retro_product_interest_baseline",
  "manipulation_check_q5",
  "digital_fatigue_q6",
  "digital_fatigue_q7",
  "digital_fatigue_q8",
  "vicarious_nostalgia_q9",
  "vicarious_nostalgia_q10",
  "vicarious_nostalgia_q11",
  "purchase_intention_q12",
  "purchase_intention_q13",
  "purchase_intention_q14",
  "attention_check_q16",
];

const VALID_AGE_GROUPS = ["18_21", "22_25", "26_29"]; // under_18 / 30_plus never reach the backend
const VALID_CONDITIONS = ["Treatment", "Control"];
const VALID_SCENARIO_IDS = ["A", "B"];

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000); // up to 10s for concurrent submissions to clear
  } catch (lockErr) {
    return jsonResponse({ status: "error", message: "Server is busy, please try again." });
  }

  try {
    const body = parseBody(e);
    const validation = validatePayload(body);
    if (!validation.ok) {
      return jsonResponse({ status: "error", message: validation.message });
    }

    const sheet = getOrCreateSheet();
    ensureHeaderRow(sheet);

    if (isDuplicateResponseId(sheet, body.response_id)) {
      // Treat a repeat of the same response_id (e.g. a retried submission
      // after a flaky network response) as already recorded, not an error.
      return jsonResponse({ status: "ok", duplicate: true });
    }

    appendRow(sheet, body);
    return jsonResponse({ status: "ok" });
  } catch (err) {
    // Log technical detail server-side only; never echo raw error/stack
    // or respondent data back to the client.
    console.error("doPost error: " + (err && err.message ? err.message : err));
    return jsonResponse({ status: "error", message: "Could not record response." });
  } finally {
    lock.releaseLock();
  }
}

// Allow a simple GET for a human to confirm the deployment is live.
function doGet() {
  return ContentService.createTextOutput(
    "Logging Off, Looking Back — survey endpoint is live. POST JSON to submit a response."
  ).setMimeType(ContentService.MimeType.TEXT);
}

/* ------------------------------------------------------------------ */

function parseBody(e) {
  if (!e || !e.postData || !e.postData.contents) {
    throw new Error("Empty request body");
  }
  return JSON.parse(e.postData.contents);
}

function validatePayload(body) {
  if (!body || typeof body !== "object") return { ok: false, message: "Malformed payload." };

  for (const field of REQUIRED_FIELDS) {
    if (body[field] === undefined || body[field] === null || body[field] === "") {
      return { ok: false, message: "Missing required field: " + field };
    }
  }

  if (!VALID_AGE_GROUPS.includes(body.age_group)) {
    return { ok: false, message: "Invalid or ineligible age_group." };
  }
  if (body.consent !== "Yes") {
    return { ok: false, message: "Non-consenting responses must not be submitted." };
  }
  if (!VALID_CONDITIONS.includes(body.experimental_condition)) {
    return { ok: false, message: "Invalid experimental_condition." };
  }
  if (!VALID_SCENARIO_IDS.includes(body.scenario_id)) {
    return { ok: false, message: "Invalid scenario_id." };
  }
  for (const field of LIKERT_FIELDS) {
    const v = Number(body[field]);
    if (!Number.isInteger(v) || v < 1 || v > 5) {
      return { ok: false, message: "Invalid Likert value for " + field };
    }
  }
  if (typeof body.response_id !== "string" || body.response_id.length < 8) {
    return { ok: false, message: "Invalid response_id." };
  }

  return { ok: true };
}

function getOrCreateSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SHEET_NAME);
  return sheet;
}

function ensureHeaderRow(sheet) {
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(COLUMNS);
    sheet.setFrozenRows(1);
  }
}

function isDuplicateResponseId(sheet, responseId) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return false;
  const idColIndex = COLUMNS.indexOf("Response_ID") + 1;
  const ids = sheet.getRange(2, idColIndex, lastRow - 1, 1).getValues();
  return ids.some((row) => row[0] === responseId);
}

function appendRow(sheet, body) {
  const wishlistHas = (key) => (Number(body[key]) === 1 ? 1 : 0);

  const row = [
    body.response_id,
    new Date(), // server-generated timestamp, not trusted from the client
    body.consent,
    body.age_group,
    body.eligible === true || body.eligible === "true",
    body.digital_device_usage,
    Number(body.retro_product_interest_baseline),
    body.experimental_condition,
    body.scenario_id,
    Number(body.manipulation_check_q5),
    Number(body.digital_fatigue_q6),
    Number(body.digital_fatigue_q7),
    Number(body.digital_fatigue_q8),
    Number(body.vicarious_nostalgia_q9),
    Number(body.vicarious_nostalgia_q10),
    Number(body.vicarious_nostalgia_q11),
    Number(body.purchase_intention_q12),
    Number(body.purchase_intention_q13),
    Number(body.purchase_intention_q14),
    wishlistHas("retro_technology_interest"),
    wishlistHas("retro_fashion_interest"),
    wishlistHas("retro_entertainment_interest"),
    wishlistHas("retro_accessory_interest"),
    wishlistHas("retro_room_decor_interest"),
    wishlistHas("none_of_the_above"),
    Number(body.attention_check_q16),
    Number(body.attention_check_q16) === 5 ? 1 : 0,
    "Completed",
  ];

  sheet.appendRow(row);
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}