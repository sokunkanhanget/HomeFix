import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Router } from "express";
import { PGlite } from "@electric-sql/pglite";
import { createApp } from "../app.js";
import { runMigrations } from "../db/migrator.js";
import { createShopRouter } from "./shops.js";

// GET /api/shops/emergency against the real schema: PGlite runs actual
// PostgreSQL in memory with the project's migrations applied.
let db;
let server;
let baseUrl;
let failQueries = false;

before(async () => {
  db = new PGlite();
  const client = {
    async query(sql, values) {
      if (failQueries) throw new Error("connection to 10.0.0.5 failed: password for admin is wrong");
      if (values) return db.query(sql, values);
      return (await db.exec(sql)).at(-1) ?? { rows: [] };
    },
    release() {},
  };
  const database = { query: client.query, connect: async () => client };
  await runMigrations(database, { logger: { log() {} } });

  const api = Router();
  api.use("/shops", createShopRouter(database));
  server = createApp({ router: api }).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api/shops/emergency`;
});

after(() => new Promise((resolve) => server.close(resolve)));

beforeEach(async () => {
  failQueries = false;
  await db.exec("TRUNCATE shop_registrations, users RESTART IDENTITY CASCADE");
});

let ownerCount = 0;
async function addShop({ name, status = "approved", supportsEmergency = true, category = "Electrical", ...rest }) {
  ownerCount += 1;
  const { rows: [owner] } = await db.query(
    "INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, 'hash', 'owner') RETURNING id",
    [`Owner ${ownerCount}`, `owner${ownerCount}@example.com`],
  );
  await db.query(
    `INSERT INTO shop_registrations
       (owner_id, name, category, address, description, phone, email, operating_hours, service_type, supports_emergency, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      owner.id, name, category, rest.address ?? "Street 271, Phnom Penh", rest.description ?? "",
      rest.phone ?? "012345678", rest.email ?? null, rest.operatingHours ?? null, rest.serviceType ?? null,
      supportsEmergency, status,
    ],
  );
}

async function get(query = "") {
  const response = await fetch(`${baseUrl}${query}`);
  return { status: response.status, body: await response.json() };
}

const names = (body) => body.data.map((shop) => shop.name);

test("emergency availability is stored in the database and defaults to off", async () => {
  const { rows: [column] } = await db.query(
    `SELECT data_type, is_nullable, column_default FROM information_schema.columns
     WHERE table_name = 'shop_registrations' AND column_name = 'supports_emergency'`,
  );
  assert.deepEqual(column, { data_type: "boolean", is_nullable: "NO", column_default: "false" });

  const { rows: [owner] } = await db.query(
    "INSERT INTO users (name, email, password_hash, role) VALUES ('O', 'o@example.com', 'hash', 'owner') RETURNING id",
  );
  await db.query(
    "INSERT INTO shop_registrations (owner_id, name, category, address, status) VALUES ($1, 'Default Shop', 'Electrical', 'Phnom Penh', 'approved')",
    [owner.id],
  );
  assert.deepEqual(names((await get()).body), [], "a shop that never opted in is not an emergency shop");
});

test("only approved shops that offer emergency services are returned", async () => {
  await addShop({ name: "Approved Emergency" });
  await addShop({ name: "Approved No Emergency", supportsEmergency: false });
  await addShop({ name: "Pending Emergency", status: "pending" });
  await addShop({ name: "Rejected Emergency", status: "rejected" });

  const { status, body } = await get();

  assert.equal(status, 200);
  assert.deepEqual(names(body), ["Approved Emergency"]);
  assert.equal(body.pagination.total, 1, "excluded shops are not counted either");
});

test("shops whose owner account is deactivated are excluded until reactivated", async () => {
  await addShop({ name: "Active Owner Shop" });
  await addShop({ name: "Deactivated Owner Shop" });
  await db.query("UPDATE users SET is_active = FALSE WHERE id = (SELECT owner_id FROM shop_registrations WHERE name = 'Deactivated Owner Shop')");

  const { body } = await get();
  assert.deepEqual(names(body), ["Active Owner Shop"]);
  assert.equal(body.pagination.total, 1);

  await db.query("UPDATE users SET is_active = TRUE");
  assert.deepEqual(names((await get()).body), ["Active Owner Shop", "Deactivated Owner Shop"]);
});

test("each shop includes name, location, contact information and supported services", async () => {
  await addShop({
    name: "Spark Electric 24/7",
    category: "Electrical",
    address: "Street 516, Toul Kork, Phnom Penh",
    description: "Wiring faults and breaker repairs.",
    phone: "012 345 678",
    email: "help@spark.example",
    operatingHours: "Every day 7:00-22:00",
    serviceType: "Home visit",
  });

  const { body } = await get();

  assert.deepEqual(body.data, [{
    id: "1",
    name: "Spark Electric 24/7",
    description: "Wiring faults and breaker repairs.",
    location: "Street 516, Toul Kork, Phnom Penh",
    address: "Street 516, Toul Kork, Phnom Penh",
    phone: "012 345 678",
    email: "help@spark.example",
    operatingHours: "Every day 7:00-22:00",
    serviceType: "Home visit",
    supportsEmergency: true,
    category: "Electrical",
    categories: [{ slug: "electrical", name: "Electrical" }],
  }]);
  assert.ok(!("status" in body.data[0]) && !("owner_id" in body.data[0]), "no internal fields");
});

test("customers can search by location, case-insensitively and word by word", async () => {
  await addShop({ name: "Toul Kork Shop", address: "Street 516, Toul Kork, Phnom Penh" });
  await addShop({ name: "BKK Shop", address: "Street 51, BKK1, Phnom Penh" });
  await addShop({ name: "Siem Reap Shop", address: "Sivatha Blvd, Siem Reap" });

  assert.deepEqual(names((await get("?location=toul%20kork")).body), ["Toul Kork Shop"]);
  assert.deepEqual(names((await get("?location=Toul%20Kork%20Phnom%20Penh")).body), ["Toul Kork Shop"]);
  assert.deepEqual(names((await get("?location=phnom%20penh")).body), ["BKK Shop", "Toul Kork Shop"]);
  assert.deepEqual(names((await get("?location=%20%20")).body).length, 3, "a blank location means no filter");

  const { body } = await get("?location=Toul%20Kork");
  assert.deepEqual(body.filters, { location: "Toul Kork", category: null });
});

test("location search treats % and _ as plain text", async () => {
  await addShop({ name: "Normal Shop", address: "Street 1, Phnom Penh" });
  await addShop({ name: "Odd Address Shop", address: "Unit 50% Tower_A, Phnom Penh" });

  assert.deepEqual(names((await get("?location=%25")).body), ["Odd Address Shop"]);
  assert.deepEqual(names((await get("?location=_")).body), ["Odd Address Shop"]);
});

test("customers can filter by category name or slug", async () => {
  await addShop({ name: "AC Shop", category: "Air Conditioner" });
  await addShop({ name: "Power Shop", category: "Electrical" });
  await addShop({ name: "Electronics Shop", category: "TV & Electronics" });
  await addShop({ name: "Solar Shop", category: "Solar Panels" });

  assert.deepEqual(names((await get("?category=air-conditioner")).body), ["AC Shop"]);
  assert.deepEqual(names((await get("?category=Air%20Conditioner")).body), ["AC Shop"]);
  assert.deepEqual(names((await get("?category=tv-electronics")).body), ["Electronics Shop"]);
  assert.deepEqual(names((await get("?category=TV%20%26%20Electronics")).body), ["Electronics Shop"]);
  assert.deepEqual(names((await get("?category=solar-panels")).body), ["Solar Shop"], "categories outside the catalog work too");
});

test("location and category filters combine", async () => {
  await addShop({ name: "AC Toul Kork", category: "Air Conditioner", address: "Toul Kork, Phnom Penh" });
  await addShop({ name: "AC Siem Reap", category: "Air Conditioner", address: "Siem Reap" });
  await addShop({ name: "Power Toul Kork", category: "Electrical", address: "Toul Kork, Phnom Penh" });
  await addShop({ name: "AC Toul Kork Closed", category: "Air Conditioner", address: "Toul Kork", supportsEmergency: false });

  const { body } = await get("?location=toul%20kork&category=air-conditioner");

  assert.deepEqual(names(body), ["AC Toul Kork"]);
  assert.deepEqual(body.filters, { location: "toul kork", category: "air-conditioner" });
});

test("results are paginated in a stable order without overlaps", async () => {
  for (const name of ["Echo", "alpha", "Delta", "charlie", "Bravo"]) await addShop({ name });
  await addShop({ name: "Aaa Not Emergency", supportsEmergency: false });

  const pages = [];
  for (const page of [1, 2, 3]) pages.push((await get(`?page=${page}&limit=2`)).body);

  assert.deepEqual(pages.map(names), [["alpha", "Bravo"], ["charlie", "Delta"], ["Echo"]]);
  assert.deepEqual(pages[0].pagination, { page: 1, limit: 2, total: 5, totalPages: 3 });

  const beyond = await get("?page=4&limit=2");
  assert.equal(beyond.status, 200);
  assert.deepEqual(beyond.body.data, []);
  assert.equal(beyond.body.message, undefined, "a page past the end is not a 'no results' search");

  for (let index = 1; index <= 8; index += 1) await addShop({ name: `Extra ${index}` });
  assert.equal((await get()).body.data.length, 12, "default page size is 12");
});

test("no matches returns 200 with an empty list and a helpful message", async () => {
  await addShop({ name: "Phnom Penh Shop", address: "Phnom Penh" });

  const { status, body } = await get("?location=Battambang");

  assert.equal(status, 200);
  assert.deepEqual(body, {
    data: [],
    filters: { location: "Battambang", category: null },
    pagination: { page: 1, limit: 12, total: 0, totalPages: 0 },
    message: "No approved repair shops offering emergency services match your search. Try a different location or category, or submit a regular repair request.",
  });

  await db.exec("TRUNCATE shop_registrations, users RESTART IDENTITY CASCADE");
  const empty = await get();
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.body.data, []);
  assert.equal(typeof empty.body.message, "string");
});

test("invalid filters and pagination return 400 in the standard error format", async () => {
  const cases = [
    [`?location=${"a".repeat(121)}`, "location"],
    [`?category=${"a".repeat(121)}`, "category"],
    ["?location=a&location=b", "location"],
    ["?category=a&category=b", "category"],
    ["?location=a%20b%20c%20d%20e%20f%20g%20h%20i", "location"],
    ["?page=0", "page"], ["?limit=101", "limit"], ["?limit=ten", "limit"],
  ];
  for (const [query, field] of cases) {
    const { status, body } = await get(query);
    assert.equal(status, 400, query);
    assert.equal(body.message, "Validation failed.", query);
    assert.equal(body.code, "VALIDATION_ERROR", query);
    assert.equal(typeof body.errors[field], "string", query);
  }
});

test("the general shop listing still works next to the emergency route", async () => {
  await addShop({ name: "Emergency Shop" });
  await addShop({ name: "Regular Shop", supportsEmergency: false });

  const response = await fetch(baseUrl.replace(/\/emergency$/, ""));
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.pagination.total, 2);
});

test("database failures return a generic 500 without internal details", async (t) => {
  t.mock.method(console, "error", () => {});
  failQueries = true;

  const { status, body } = await get("?location=Phnom%20Penh");

  assert.equal(status, 500);
  assert.deepEqual(body, { message: "Something went wrong. Please try again later.", code: "INTERNAL_ERROR" });
});
