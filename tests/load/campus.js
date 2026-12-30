// A busy evening on campus, for a throwaway local database (see scripts/load-test.sh).
// 150 of the 1,500 students browse at once while 50 of them fight over one auction.
import http from "k6/http";
import { check, sleep } from "k6";
import { SharedArray } from "k6/data";

const students = new SharedArray("students", () => JSON.parse(open(__ENV.STUDENTS_FILE)));
const api = `${__ENV.SUPABASE_URL}/rest/v1/rpc`;
const seconds = Number(__ENV.DURATION || 45);
// Bids that lost a race or came too low are a normal answer, not an error.
const bidAnswers = http.expectedStatuses(200, 400);

export const options = {
  scenarios: {
    browse: {
      executor: "ramping-vus",
      exec: "browse",
      startVUs: 0,
      stages: [
        { duration: `${Math.ceil(seconds / 4)}s`, target: 150 },
        { duration: `${Math.floor((seconds * 3) / 4)}s`, target: 150 },
      ],
    },
    bid: { executor: "constant-vus", exec: "bid", vus: 50, duration: `${seconds}s` },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{name:search}": ["p(95)<500"],
    "http_req_duration{name:listing}": ["p(95)<500"],
    "http_req_duration{name:bid}": ["p(95)<1000"],
    checks: ["rate>0.99"],
  },
};

function call(student, name, fn, body, extra = {}) {
  return http.post(`${api}/${fn}`, JSON.stringify(body), {
    headers: {
      apikey: __ENV.SUPABASE_KEY,
      Authorization: `Bearer ${student.token}`,
      "Content-Type": "application/json",
    },
    tags: { name },
    ...extra,
  });
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];

export function browse() {
  const student = students[(__VU * 7) % students.length];
  const feed = call(student, "search", "search_listings", { p_filters: {}, p_cursor: null, p_limit: 24 });
  check(feed, { "the feed has listings": (r) => r.status === 200 && r.json("items").length > 0 });
  sleep(1 + Math.random() * 3);

  if (feed.status === 200) {
    const item = pick(feed.json("items"));
    const listing = call(student, "listing", "get_listing", { p_listing_id: item.id });
    check(listing, { "the listing opens": (r) => r.status === 200 });
  }
  sleep(1 + Math.random() * 3);
}

export function bid() {
  const student = students[students.length - 1 - (__VU % 50)];
  const amount = 100 + Math.floor((Date.now() - Number(__ENV.STARTED_AT)) / 100) * 10 + Math.floor(Math.random() * 20) * 10;
  const answer = call(student, "bid", "place_bid", { p_listing_id: __ENV.AUCTION_ID, p_maximum_amount: amount }, { responseCallback: bidAnswers });
  check(answer, { "the bid gets an answer": (r) => r.status === 200 || r.status === 400 });
  sleep(3 + Math.random() * 4);
}
