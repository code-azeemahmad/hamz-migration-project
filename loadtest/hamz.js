// Phase 7 load test (HM-037). Synthetic data only; *_test databases only.
//
// Drives the real request path: browser -> Next.js (SSR pages + BFF) -> FastAPI -> Postgres.
// Four concurrent scenarios add up to the PROPOSED 50-user baseline (thresholds.js).
// Run through Docker so nothing is installed on the host -- see loadtest/README.md.
import http from "k6/http";
import { check, group, sleep } from "k6";
import { SharedArray } from "k6/data";
import { THRESHOLDS } from "./thresholds.js";

const BASE = __ENV.BASE_URL || "http://host.docker.internal:3102";
const DURATION = __ENV.DURATION || "10m";
const SCALE = Number(__ENV.SCALE || "1"); // 1 = 50 virtual users

const seed = new SharedArray("seed", () => [JSON.parse(open(__ENV.SEED_FILE || "/seed/sessions.json"))]);

const PDF = "%PDF-1.4\n1 0 obj\n<<\n/Type /Catalog\n>>\nendobj\ntrailer\n<<\n>>\n%%EOF";

function vus(n) {
  return Math.max(1, Math.round(n * SCALE));
}

export const options = {
  scenarios: {
    public_browse: { executor: "constant-vus", vus: vus(25), duration: DURATION, exec: "publicBrowse" },
    applicant_journey: { executor: "constant-vus", vus: vus(15), duration: DURATION, exec: "applicantJourney" },
    staff_journey: { executor: "constant-vus", vus: vus(8), duration: DURATION, exec: "staffJourney" },
    public_enquiry: { executor: "constant-vus", vus: vus(2), duration: DURATION, exec: "publicEnquiry" },
  },
  thresholds: THRESHOLDS,
  summaryTrendStats: ["avg", "med", "p(90)", "p(95)", "p(99)", "max"],
};

function session(entry) {
  return {
    headers: {
      Cookie: `hamz_session=${entry.session}`,
      "X-CSRF-Token": entry.csrf,
      Origin: BASE,
      "Sec-Fetch-Site": "same-origin",
    },
  };
}

function get(path, params, name) {
  const res = http.get(`${BASE}${path}`, { ...params, tags: { kind: "read", name } });
  check(res, { [`${name} 2xx`]: (r) => r.status >= 200 && r.status < 300 });
  return res;
}

function post(path, body, params, name) {
  const res = http.post(`${BASE}${path}`, body, { ...params, tags: { kind: "write", name } });
  check(res, { [`${name} 2xx`]: (r) => r.status >= 200 && r.status < 300 });
  return res;
}

const PUBLIC_PAGES = ["/", "/services", "/about", "/contact", "/smart-assessment", "/book-consultation"];

export function publicBrowse() {
  group("public", () => {
    const page = PUBLIC_PAGES[Math.floor(Math.random() * PUBLIC_PAGES.length)];
    get(page, {}, `page ${page}`);
    get("/api/public/booking/consultation-types", {}, "bff consultation-types");
  });
  sleep(1 + Math.random() * 2);
}

export function applicantJourney() {
  const all = seed[0].applicants;
  const me = all[(__VU - 1) % all.length];
  const p = session(me);
  group("applicant", () => {
    get("/portal", p, "page /portal");
    get("/api/auth/me", p, "bff auth/me");
    get("/api/applicant/cases", p, "bff applicant cases");
    get(`/api/applicant/cases/${me.case_id}`, p, "bff applicant case detail");
    get(`/api/applicant/cases/${me.case_id}/messages`, p, "bff applicant messages");
    get("/api/applicant/documents", p, "bff applicant documents");
    get("/api/applicant/notifications", p, "bff applicant notifications");
    if (Math.random() < 0.3) {
      post(
        `/api/applicant/cases/${me.case_id}/messages`,
        JSON.stringify({ body: `Load test message ${__ITER}` }),
        { headers: { ...p.headers, "Content-Type": "application/json" } },
        "bff applicant send message",
      );
    }
    if (Math.random() < 0.1) {
      post(
        "/api/applicant/documents",
        { category: "IDENTITY", file: http.file(PDF, "load.pdf", "application/pdf") },
        p,
        "bff applicant upload",
      );
    }
  });
  sleep(2 + Math.random() * 3);
}

export function staffJourney() {
  const staff = seed[0].staff;
  const me = staff[(__VU - 1) % staff.length];
  const p = session(me);
  const cases = seed[0].applicants;
  group("staff", () => {
    get("/admin", p, "page /admin");
    const list = get("/api/admin/cases", p, "bff admin cases");
    let mine = [];
    try {
      mine = list.json() || [];
    } catch (_) {
      mine = [];
    }
    const target = mine.length ? mine[Math.floor(Math.random() * mine.length)].id : cases[0].case_id;
    get(`/api/admin/cases/${target}`, p, "bff admin case detail");
    get(`/api/admin/cases/${target}/notes`, p, "bff admin notes");
    get("/api/admin/enquiries", p, "bff admin enquiries");
    get("/api/admin/messages/threads", p, "bff admin threads");
    if (Math.random() < 0.2 && mine.length) {
      post(
        `/api/admin/cases/${target}/notes`,
        JSON.stringify({ body: `Load test internal note ${__ITER}` }),
        { headers: { ...p.headers, "Content-Type": "application/json" } },
        "bff admin add note",
      );
    }
  });
  sleep(2 + Math.random() * 3);
}

export function publicEnquiry() {
  const uid = `${__VU}-${__ITER}-${Date.now()}`;
  post(
    "/api/public/enquiries",
    JSON.stringify({
      full_name: "Load Test Visitor",
      email: `load.visitor.${uid}@example.com`,
      preferred_contact_method: "EMAIL",
      category: "Skilled",
      message: "Synthetic load-test enquiry for the Phase 7 baseline.",
      source_page: "/contact",
      consent_accepted: true,
      form_started_at: Date.now() - 30000,
    }),
    { headers: { "Content-Type": "application/json", Origin: BASE, "Sec-Fetch-Site": "same-origin" } },
    "bff public enquiry",
  );
  sleep(5 + Math.random() * 5);
}
