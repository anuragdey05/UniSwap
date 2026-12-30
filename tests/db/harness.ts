import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import pg from "pg";
import { createBackend, type RpcClient } from "../../lib/backend/api.ts";
import type { AuctionInput, NewListing, Result } from "../../lib/backend/types.ts";

pg.types.setTypeParser(pg.types.builtins.NUMERIC, Number);

const serverUrl = process.env.TEST_DATABASE_URL ?? "postgres://postgres@127.0.0.1:5432/postgres";
const root = new URL("../../", import.meta.url);

/** A new database with every migration and the seed applied, dropped by `close`. */
export async function createDatabase() {
  const connections: { end(): Promise<void> }[] = [];
  try {
    return await build(connections);
  } catch (error) {
    // Open connections would keep the test process alive.
    await Promise.all(connections.map((c) => c.end()));
    throw error;
  }
}

async function build(connections: { end(): Promise<void> }[]) {
  const name = `uniswap_test_${randomUUID().replaceAll("-", "")}`;
  const server = new pg.Client({ connectionString: serverUrl });
  connections.push(server);
  await server.connect();
  await server.query(`create database ${name}`);
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  const pool = new pg.Pool({ connectionString: url.href, max: 20 });
  connections.push(pool);

  const stub = await readFile(new URL("tests/db/supabase-stub.sql", root), "utf8");
  await pool.query(stub);
  const migrations = new URL("supabase/migrations/", root);
  for (const file of (await readdir(migrations)).filter((f) => f.endsWith(".sql")).sort()) {
    // Plain Postgres has no pg_cron; the stub provides cron.schedule.
    const sql = (await readFile(new URL(file, migrations), "utf8")).replace(/create extension[^;]*pg_cron[^;]*;/i, "");
    await pool.query(sql).catch((error) => {
      throw new Error(`${file}: ${error.message} (position ${error.position}) ${error.where ?? ""}`);
    });
  }
  for (const file of ["categories.sql", "seed.sql"]) {
    await pool.query(await readFile(new URL(`supabase/${file}`, root), "utf8"));
  }
  await pool.query(
    "insert into public.institutions (name, slug, allowed_email_domain) values ('Other', 'other', 'other.edu')",
  );

  /** Runs SQL as the database owner. */
  const sql = async (text: string, values: unknown[] = []) => (await pool.query(text, values)).rows;

  /** Runs SQL the way a signed-in client would, under row-level security. */
  async function sqlAs(userId: string | null, text: string, values: unknown[] = [], topic = "") {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("select set_config('request.jwt.claims', $1, true), set_config('realtime.topic', $2, true)", [
        userId ? JSON.stringify({ sub: userId }) : "",
        topic,
      ]);
      await client.query(`set local role ${userId ? "authenticated" : "anon"}`);
      const { rows } = await client.query(text, values);
      await client.query("commit");
      return rows;
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }

  /** The app's typed client, signed in as `userId`. */
  function backendFor(userId: string | null) {
    const rpc: RpcClient["rpc"] = async (name, args = {}) => {
      const names = Object.keys(args);
      const values = Object.values(args).map((value) => {
        const isTextArray = Array.isArray(value) && value.every((item) => typeof item === "string");
        return value !== null && typeof value === "object" && !isTextArray ? JSON.stringify(value) : value;
      });
      const list = names.map((arg, i) => `${arg} => $${i + 1}`).join(", ");
      try {
        const rows = await sqlAs(userId, `select public.${name}(${list}) as result`, values);
        return { data: rows[0].result === "" ? null : rows[0].result, error: null };
      } catch (error) {
        return { data: null, error: error as { code: string; hint?: string; message: string } };
      }
    };
    return createBackend({ rpc });
  }

  let count = 0;
  async function person(name = "Student", domain = "college.edu") {
    count += 1;
    const [{ id }] = await sql(
      "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
      [`student${count}@${domain}`, JSON.stringify({ display_name: name })],
    );
    return { id: id as string, ...backendFor(id) };
  }
  type TestPerson = Awaited<ReturnType<typeof person>>;

  const [{ id: categoryId }] = await sql("select id from public.categories where slug = 'electronics'");
  const basics = {
    title: "Casio scientific calculator",
    description: "Works well, used for two semesters.",
    condition: "good" as const,
    categoryId: categoryId as string,
  };

  async function publish(seller: TestPerson, listing: NewListing) {
    const draft = value(await seller.createListing(listing));
    return value(await seller.publishListing(draft.id));
  }
  const fixedPrice = (seller: TestPerson, extra: Partial<NewListing> & { price?: number; acceptsOffers?: boolean } = {}) =>
    publish(seller, { ...basics, price: 1000, acceptsOffers: true, ...extra, format: "fixed_price" } as NewListing);
  const auction = (seller: TestPerson, extra: Partial<AuctionInput> = {}) =>
    publish(seller, {
      ...basics,
      format: "auction",
      auction: { startPrice: 100, bidIncrement: 10, durationHours: 24, ...extra },
    });

  /** Moves an auction so that it ends `seconds` from now. */
  const endIn = (listingId: string, seconds: number) =>
    sql(
      `update public.auctions set starts_at = now() - interval '1 day',
         ends_at = now() + make_interval(secs => $2) where listing_id = $1`,
      [listingId, seconds],
    );

  async function close() {
    // Dropping the database ends idle connections; that is not a failure.
    pool.on("error", () => {});
    await pool.end();
    await server.query(`drop database ${name} with (force)`);
    await server.end();
  }

  return { sql, sqlAs, backendFor, person, basics, fixedPrice, auction, endIn, close };
}

/** The data of a successful result; fails the test otherwise. */
export function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
  return result.data;
}

/** The error code of a result, or "ok". */
export const code = (result: Result<unknown>) => (result.ok ? "ok" : result.error.code);
