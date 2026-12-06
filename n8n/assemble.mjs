import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const canonical = readFileSync(join(root, "canonical.js"), "utf8").trim();
const hmac = readFileSync(join(root, "hmac.js"), "utf8").trim();
const preamble = `const crypto = require("crypto");\n${canonical}\n${hmac}\n`;

const ERROR_WORKFLOW_ID = "11111111-1111-4111-8111-111111111111";

let sequence = 0;
function id(suffix = "node") {
  sequence += 1;
  const tail = `${sequence}${suffix}`.replace(/[^a-z0-9]/gi, "").slice(0, 12).padStart(12, "0");
  return `22222222-2222-4222-8222-${tail}`;
}

function code(name, position, js, mode = "runOnceForAllItems") {
  return {
    id: id(String(position[0]) + String(position[1])),
    name,
    type: "n8n-nodes-base.code",
    typeVersion: 2,
    position,
    parameters: { mode, language: "javaScript", jsCode: js },
  };
}

function http(name, position, method) {
  const sendBody = method === "POST";
  return {
    id: id(`http${position[0]}${position[1]}`),
    name,
    type: "n8n-nodes-base.httpRequest",
    typeVersion: 4.2,
    position,
    parameters: {
      method,
      url: "={{ $json.url }}",
      sendHeaders: true,
      headerParameters: {
        parameters: [
          { name: "X-LendLoop-Timestamp", value: "={{ $json.timestamp }}" },
          { name: "X-LendLoop-Signature", value: "={{ $json.signature }}" },
        ],
      },
      sendBody,
      ...(sendBody
        ? {
            contentType: "raw",
            rawContentType: "application/json",
            body: "={{ $json.body }}",
          }
        : {}),
      options: {
        timeout: 15000,
        response: {
          response: {
            fullResponse: true,
            neverError: true,
            responseFormat: "json",
          },
        },
      },
    },
  };
}

function wait(name, position, seconds) {
  return {
    id: id(`wait${seconds}${position[0]}`),
    name,
    type: "n8n-nodes-base.wait",
    typeVersion: 1.1,
    position,
    webhookId: id(`wh${seconds}${position[0]}`),
    parameters: { resume: "timeInterval", amount: seconds, unit: "seconds" },
  };
}

function branch(name, position, expression) {
  return {
    id: id(`if${position[0]}${position[1]}`),
    name,
    type: "n8n-nodes-base.if",
    typeVersion: 2.2,
    position,
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: "", typeValidation: "loose", version: 2 },
        conditions: [
          {
            id: `${name}-cond`,
            leftValue: expression,
            rightValue: "",
            operator: { type: "boolean", operation: "true" },
          },
        ],
        combinator: "and",
      },
      options: {},
    },
  };
}

function statusOk(name, position) {
  return {
    id: id(`ok${position[0]}${position[1]}`),
    name,
    type: "n8n-nodes-base.if",
    typeVersion: 2.2,
    position,
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: "", typeValidation: "loose", version: 2 },
        conditions: [
          {
            id: `${name}-low`,
            leftValue: "={{ $json.statusCode }}",
            rightValue: 200,
            operator: { type: "number", operation: "gte" },
          },
          {
            id: `${name}-high`,
            leftValue: "={{ $json.statusCode }}",
            rightValue: 300,
            operator: { type: "number", operation: "lt" },
          },
        ],
        combinator: "and",
      },
      options: {},
    },
  };
}

function email(name, position, to, subject, text) {
  return {
    id: id(`mail${position[0]}`),
    name,
    type: "n8n-nodes-base.emailSend",
    typeVersion: 2.1,
    position,
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 2000,
    credentials: { smtp: { id: "lendloop-smtp", name: "LendLoop SMTP" } },
    parameters: {
      fromEmail: "={{ $env.NOTIFY_FROM_EMAIL }}",
      toEmail: to,
      subject,
      emailFormat: "text",
      text,
    },
  };
}

function respond(name, position, statusCode, body) {
  return {
    id: id(`res${statusCode}${position[1]}`),
    name,
    type: "n8n-nodes-base.respondToWebhook",
    typeVersion: 1.1,
    position,
    parameters: {
      respondWith: "json",
      responseBody: body,
      options: { responseCode: statusCode },
    },
  };
}

function link(map, from, output, to) {
  map[from] ??= { main: [] };
  map[from].main[output] ??= [];
  map[from].main[output].push({ node: to, type: "main", index: 0 });
}

const verifyRequest = `${preamble}
const MAX_SKEW_MS = 5 * 60 * 1000;
const secret = $env.LENDLOOP_HMAC_SECRET;
if (!secret) throw new Error("LENDLOOP_HMAC_SECRET is not set");
const item = $input.first().json;
const headers = item.headers || {};
const timestamp = headers["x-lendloop-timestamp"] || headers["X-LendLoop-Timestamp"] || "";
const signature = headers["x-lendloop-signature"] || headers["X-LendLoop-Signature"] || "";
const payload = item.body ?? {};
const body = canonicalJson(payload);
const stamped = Number(timestamp);
let valid = false;
let reason = "invalid_signature";
if (!timestamp || !signature) reason = "missing_signature";
else if (!Number.isFinite(stamped) || Math.abs(Date.now() - stamped) > MAX_SKEW_MS) reason = "stale_timestamp";
else {
  const expected = sign(secret, String(timestamp), "POST", "loan-requested", body);
  const provided = String(signature).trim().toLowerCase().replace(/^sha256=/, "");
  valid = timingSafeEqualHex(expected, provided);
  if (!valid) reason = "invalid_signature";
}
if (!valid) return [{ json: { valid: false, reason } }];
const due = payload.proposedDueDate ? new Date(payload.proposedDueDate).toISOString() : "unspecified";
const text = [
  payload.borrowerName + " asked to borrow \\"" + payload.itemName + "\\" (" + payload.itemCategory + ").",
  "Proposed due date: " + due,
  payload.note ? "Note: " + payload.note : "",
  "",
  "Open LendLoop to approve or decline.",
].filter(Boolean).join("\\n");
return [{ json: { valid: true, duplicate: false, ...payload, text } }];
`;

const dedupe = `
const data = $getWorkflowStaticData("global");
if (!data.seen) data.seen = {};
const item = $input.first().json;
const loanId = String(item.loanId || "");
if (data.seen[loanId]) return [{ json: { ...item, duplicate: true } }];
data.seen[loanId] = Date.now();
const ids = Object.keys(data.seen);
if (ids.length > 5000) {
  ids.sort((a, b) => data.seen[a] - data.seen[b]).slice(0, ids.length - 4000).forEach((key) => delete data.seen[key]);
}
return [{ json: { ...item, duplicate: false } }];
`;

const requestNodes = [
  {
    id: id("1"),
    name: "Loan requested",
    type: "n8n-nodes-base.webhook",
    typeVersion: 2,
    position: [0, 300],
    webhookId: "33333333-3333-4333-8333-333333333301",
    parameters: { httpMethod: "POST", path: "loan-requested", responseMode: "responseNode", options: {} },
  },
  code("Verify signature", [260, 300], verifyRequest),
  branch("Signature valid?", [520, 300], "={{ $json.valid }}"),
  respond("Reject signature", [780, 480], 401, "={{ { ok: false, error: $json.reason } }}"),
  code("Deduplicate", [780, 180], dedupe),
  branch("Already sent?", [1040, 180], "={{ $json.duplicate }}"),
  respond("Ack duplicate", [1300, 360], 200, "={{ { ok: true, duplicate: true } }}"),
  branch("Email mode?", [1300, 80], '={{ $env.NOTIFY_MODE === "email" }}'),
  email(
    "Email owner",
    [1560, 0],
    "={{ $json.ownerEmail }}",
    '={{ "Borrow request: " + $json.itemName }}',
    "={{ $json.text }}",
  ),
  code(
    "Log notification",
    [1560, 200],
    'const item = $input.first().json;\nreturn [{ json: { channel: "log", to: item.ownerEmail, subject: "Borrow request: " + item.itemName, text: item.text } }];',
  ),
  respond("Ack", [1820, 120], 200, "={{ { ok: true } }}"),
  {
    id: id("note1"),
    name: "How this workflow works",
    type: "n8n-nodes-base.stickyNote",
    typeVersion: 1,
    position: [-40, 40],
    parameters: {
      width: 420,
      height: 220,
      content:
        "## Request notification\\n\\nConvex signs `timestamp.POST.loan-requested.<canonical json>`.\\nThis workflow checks the signature, drops replays of the same loan id, then emails or logs based on NOTIFY_MODE.\\n\\nWire the error workflow to LendLoop Error Handler after import.",
    },
  },
];

const requestConnections = {};
link(requestConnections, "Loan requested", 0, "Verify signature");
link(requestConnections, "Verify signature", 0, "Signature valid?");
link(requestConnections, "Signature valid?", 0, "Deduplicate");
link(requestConnections, "Signature valid?", 1, "Reject signature");
link(requestConnections, "Deduplicate", 0, "Already sent?");
link(requestConnections, "Already sent?", 0, "Ack duplicate");
link(requestConnections, "Already sent?", 1, "Email mode?");
link(requestConnections, "Email mode?", 0, "Email owner");
link(requestConnections, "Email mode?", 1, "Log notification");
link(requestConnections, "Email owner", 0, "Ack");
link(requestConnections, "Log notification", 0, "Ack");

function signGet(attempt) {
  return `${preamble}
const secret = $env.LENDLOOP_HMAC_SECRET;
if (!secret) throw new Error("LENDLOOP_HMAC_SECRET is not set");
const base = String($env.CONVEX_SITE_URL || "").replace(/\\/$/, "");
if (!base) throw new Error("CONVEX_SITE_URL is not set");
const timestamp = Date.now().toString();
const path = "/n8n/loans/overdue";
const signature = sign(secret, timestamp, "GET", path, "");
return [{ json: { url: base + path, timestamp, signature, attempt: ${attempt} } }];
`;
}

const compose = `
const loan = $json;
const due = loan.dueDate ? new Date(loan.dueDate).toISOString() : "unknown";
const text = [
  "Hi " + loan.ownerName + ",",
  "",
  loan.borrowerName + ' still has "' + loan.itemName + '". It was due ' + due + ".",
  "Mark it returned in LendLoop once you have it back.",
].join("\\n");
return { json: { ...loan, text } };
`;

const prepare = `${preamble}
const loan = $("Compose notice").item.json;
const base = String($env.CONVEX_SITE_URL || "").replace(/\\/$/, "");
const reminderSentAt = Date.now();
const payload = {
  loanId: loan.loanId,
  idempotencyKey: loan.idempotencyKey,
  reminderSentAt,
};
return {
  json: {
    url: base + "/n8n/loans/remind",
    body: canonicalJson(payload),
    loanId: loan.loanId,
    idempotencyKey: loan.idempotencyKey,
    itemName: loan.itemName,
    ownerEmail: loan.ownerEmail,
  },
};
`;

function signPost() {
  return `${preamble}
const prepared = $("Prepare reminder").item.json;
const secret = $env.LENDLOOP_HMAC_SECRET;
const timestamp = Date.now().toString();
const signature = sign(secret, timestamp, "POST", "/n8n/loans/remind", prepared.body);
return { json: { ...prepared, timestamp, signature } };
`;
}

const expand = `
const payload = $json.body || {};
const loans = Array.isArray(payload.loans) ? payload.loans : [];
return loans.map((loan) => ({ json: loan }));
`;

const throwGet = `
const status = $json.statusCode || "no status";
throw new Error("Convex overdue fetch failed (" + status + "): " + JSON.stringify($json.body || $json));
`;

const throwPost = `
const status = $json.statusCode || "no status";
throw new Error("Convex reminder write-back failed (" + status + "): " + JSON.stringify($json.body || $json));
`;

const summarize = `
return { json: { loanId: $("Prepare reminder").item.json.loanId, statusCode: $json.statusCode, body: $json.body } };
`;

const overdueNodes = [
  {
    id: id("sched"),
    name: "Every day at 08:00 UTC",
    type: "n8n-nodes-base.scheduleTrigger",
    typeVersion: 1.2,
    position: [0, 300],
    parameters: {
      rule: { interval: [{ field: "days", daysInterval: 1, triggerAtHour: 8, triggerAtMinute: 0 }] },
    },
  },
  code("Sign overdue fetch 1", [240, 300], signGet(1)),
  http("Fetch overdue 1", [480, 300], "GET"),
  statusOk("Fetch ok 1?", [720, 300]),
  wait("Wait 1s", [720, 480], 1),
  code("Sign overdue fetch 2", [960, 480], signGet(2)),
  http("Fetch overdue 2", [1200, 480], "GET"),
  statusOk("Fetch ok 2?", [1440, 480]),
  wait("Wait 2s", [1440, 660], 2),
  code("Sign overdue fetch 3", [1680, 660], signGet(3)),
  http("Fetch overdue 3", [1920, 660], "GET"),
  statusOk("Fetch ok 3?", [2160, 660]),
  code("Give up on fetch", [2400, 820], throwGet),
  code("Expand loans", [1680, 200], expand),
  code("Compose notice", [1920, 200], compose, "runOnceForEachItem"),
  branch("Email reminder?", [2160, 200], '={{ $env.NOTIFY_MODE === "email" }}'),
  email(
    "Email reminder",
    [2400, 80],
    '={{ $("Compose notice").item.json.ownerEmail }}',
    '={{ "Overdue: " + $("Compose notice").item.json.itemName }}',
    '={{ $("Compose notice").item.json.text }}',
  ),
  code(
    "Log reminder",
    [2400, 320],
    'const item = $("Compose notice").item.json;\nreturn { json: { channel: "log", to: item.ownerEmail, text: item.text } };',
    "runOnceForEachItem",
  ),
  code("Prepare reminder", [2640, 200], prepare, "runOnceForEachItem"),
  code("Sign write-back 1", [2880, 200], signPost(), "runOnceForEachItem"),
  http("Write back 1", [3120, 200], "POST"),
  statusOk("Write ok 1?", [3360, 200]),
  wait("Wait 1s before retry", [3360, 400], 1),
  code("Sign write-back 2", [3600, 400], signPost(), "runOnceForEachItem"),
  http("Write back 2", [3840, 400], "POST"),
  statusOk("Write ok 2?", [4080, 400]),
  wait("Wait 2s before retry", [4080, 580], 2),
  code("Sign write-back 3", [4320, 580], signPost(), "runOnceForEachItem"),
  http("Write back 3", [4560, 580], "POST"),
  statusOk("Write ok 3?", [4800, 580]),
  wait("Wait 4s before retry", [4800, 760], 4),
  code("Sign write-back 4", [5040, 760], signPost(), "runOnceForEachItem"),
  http("Write back 4", [5280, 760], "POST"),
  statusOk("Write ok 4?", [5520, 760]),
  code("Give up on write-back", [5760, 920], throwPost, "runOnceForEachItem"),
  code("Record result", [5760, 200], summarize, "runOnceForEachItem"),
  {
    id: id("note2"),
    name: "Backoff",
    type: "n8n-nodes-base.stickyNote",
    typeVersion: 1,
    position: [240, 40],
    parameters: {
      width: 460,
      height: 200,
      content:
        "## Daily overdue reminders\\n\\nGET /n8n/loans/overdue is signed and retried after 1s then 2s.\\nEach reminder is sent, then POSTed to /n8n/loans/remind with the idempotency key from Convex.\\nWrite-back retries wait 1s, 2s, then 4s and re-sign so the timestamp stays fresh.\\nA thrown error is handled by LendLoop Error Handler.",
    },
  },
];

const overdueConnections = {};
link(overdueConnections, "Every day at 08:00 UTC", 0, "Sign overdue fetch 1");
link(overdueConnections, "Sign overdue fetch 1", 0, "Fetch overdue 1");
link(overdueConnections, "Fetch overdue 1", 0, "Fetch ok 1?");
link(overdueConnections, "Fetch ok 1?", 0, "Expand loans");
link(overdueConnections, "Fetch ok 1?", 1, "Wait 1s");
link(overdueConnections, "Wait 1s", 0, "Sign overdue fetch 2");
link(overdueConnections, "Sign overdue fetch 2", 0, "Fetch overdue 2");
link(overdueConnections, "Fetch overdue 2", 0, "Fetch ok 2?");
link(overdueConnections, "Fetch ok 2?", 0, "Expand loans");
link(overdueConnections, "Fetch ok 2?", 1, "Wait 2s");
link(overdueConnections, "Wait 2s", 0, "Sign overdue fetch 3");
link(overdueConnections, "Sign overdue fetch 3", 0, "Fetch overdue 3");
link(overdueConnections, "Fetch overdue 3", 0, "Fetch ok 3?");
link(overdueConnections, "Fetch ok 3?", 0, "Expand loans");
link(overdueConnections, "Fetch ok 3?", 1, "Give up on fetch");
link(overdueConnections, "Expand loans", 0, "Compose notice");
link(overdueConnections, "Compose notice", 0, "Email reminder?");
link(overdueConnections, "Email reminder?", 0, "Email reminder");
link(overdueConnections, "Email reminder?", 1, "Log reminder");
link(overdueConnections, "Email reminder", 0, "Prepare reminder");
link(overdueConnections, "Log reminder", 0, "Prepare reminder");
link(overdueConnections, "Prepare reminder", 0, "Sign write-back 1");
link(overdueConnections, "Sign write-back 1", 0, "Write back 1");
link(overdueConnections, "Write back 1", 0, "Write ok 1?");
link(overdueConnections, "Write ok 1?", 0, "Record result");
link(overdueConnections, "Write ok 1?", 1, "Wait 1s before retry");
link(overdueConnections, "Wait 1s before retry", 0, "Sign write-back 2");
link(overdueConnections, "Sign write-back 2", 0, "Write back 2");
link(overdueConnections, "Write back 2", 0, "Write ok 2?");
link(overdueConnections, "Write ok 2?", 0, "Record result");
link(overdueConnections, "Write ok 2?", 1, "Wait 2s before retry");
link(overdueConnections, "Wait 2s before retry", 0, "Sign write-back 3");
link(overdueConnections, "Sign write-back 3", 0, "Write back 3");
link(overdueConnections, "Write back 3", 0, "Write ok 3?");
link(overdueConnections, "Write ok 3?", 0, "Record result");
link(overdueConnections, "Write ok 3?", 1, "Wait 4s before retry");
link(overdueConnections, "Wait 4s before retry", 0, "Sign write-back 4");
link(overdueConnections, "Sign write-back 4", 0, "Write back 4");
link(overdueConnections, "Write back 4", 0, "Write ok 4?");
link(overdueConnections, "Write ok 4?", 0, "Record result");
link(overdueConnections, "Write ok 4?", 1, "Give up on write-back");

const errorNodes = [
  {
    id: id("err"),
    name: "Error trigger",
    type: "n8n-nodes-base.errorTrigger",
    typeVersion: 1,
    position: [0, 300],
    parameters: {},
  },
  code(
    "Format error",
    [260, 300],
    `const execution = $json.execution || {};
const workflow = $json.workflow || {};
return [{
  json: {
    workflow: workflow.name || "unknown",
    executionId: execution.id || "",
    lastNode: execution.lastNodeExecuted || "",
    message: (execution.error && execution.error.message) || "Unknown error",
    time: new Date().toISOString(),
  },
}];`,
  ),
  branch("Alert by email?", [520, 300], '={{ $env.NOTIFY_MODE === "email" && !!$env.ALERT_EMAIL }}'),
  email(
    "Email alert",
    [780, 180],
    "={{ $env.ALERT_EMAIL }}",
    '={{ "LendLoop workflow error: " + $json.workflow }}',
    '={{ $json.message + "\\nNode: " + $json.lastNode + "\\nExecution: " + $json.executionId }}',
  ),
  code(
    "Keep in execution log",
    [780, 420],
    "return [{ json: { ...$input.first().json, channel: \"log\" } }];",
  ),
];

const errorConnections = {};
link(errorConnections, "Error trigger", 0, "Format error");
link(errorConnections, "Format error", 0, "Alert by email?");
link(errorConnections, "Alert by email?", 0, "Email alert");
link(errorConnections, "Alert by email?", 1, "Keep in execution log");

function workflow(name, workflowId, nodes, connections) {
  return {
    id: workflowId,
    name,
    nodes,
    connections,
    settings: {
      executionOrder: "v1",
      timezone: "UTC",
      ...(workflowId === ERROR_WORKFLOW_ID ? {} : { errorWorkflow: ERROR_WORKFLOW_ID }),
    },
    pinData: {},
    staticData: null,
  };
}

writeFileSync(
  join(root, "request-notification.json"),
  JSON.stringify(workflow("LendLoop Request Notification", "22222222-2222-4222-8222-222222222201", requestNodes, requestConnections), null, 2) + "\n",
);
writeFileSync(
  join(root, "overdue-reminders.json"),
  JSON.stringify(workflow("LendLoop Overdue Reminders", "22222222-2222-4222-8222-222222222202", overdueNodes, overdueConnections), null, 2) + "\n",
);
writeFileSync(
  join(root, "error-handler.json"),
  JSON.stringify(workflow("LendLoop Error Handler", ERROR_WORKFLOW_ID, errorNodes, errorConnections), null, 2) + "\n",
);
