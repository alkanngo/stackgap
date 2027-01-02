import { connect, createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { sql as query } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { closeDb, getDb, getSql } from "./client";

// A stand-in in front of the test database. It notes every query that a client sends outside a
// transaction before the ReadyForQuery of the one before: Supabase's pooler mixes those up.
const baseUrl = process.env.DATABASE_URL;
if (!baseUrl) throw new Error("DATABASE_URL is required for database tests");
const target = new URL(baseUrl);

let pipelined = 0;
let proxy: Server;
let proxyUrl: string;
const sockets = new Set<Socket>();

/** Calls `onMessage` for each whole protocol message; the client's first one has no type byte. */
function reader(startup: boolean, onMessage: (type: string, body: Buffer) => void) {
  let rest = Buffer.alloc(0);
  return (chunk: Buffer) => {
    rest = Buffer.concat([rest, chunk]);
    for (;;) {
      const head = startup ? 0 : 1;
      if (rest.length < head + 4) return;
      const end = head + rest.readUInt32BE(head);
      if (rest.length < end) return;
      onMessage(startup ? "" : String.fromCharCode(rest[0]!), rest.subarray(head + 4, end));
      rest = rest.subarray(end);
      startup = false;
    }
  };
}

beforeAll(async () => {
  proxy = createServer((client) => {
    const server = connect(Number(target.port || 5432), target.hostname);
    let waiting = 0;
    let status = "I";
    client.on(
      "data",
      reader(true, (type) => {
        if (["Q", "P", "B"].includes(type) && waiting > 0 && status === "I") pipelined++;
        if (type === "Q" || type === "S") waiting++;
      }),
    );
    server.on(
      "data",
      reader(false, (type, body) => {
        if (type !== "Z") return;
        waiting = Math.max(0, waiting - 1);
        status = String.fromCharCode(body[0]!);
      }),
    );
    for (const socket of [client, server]) {
      sockets.add(socket);
      socket.on("error", () => socket.destroy());
    }
    client.pipe(server);
    server.pipe(client);
  });
  await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
  const url = new URL(target);
  url.hostname = "127.0.0.1";
  url.port = String((proxy.address() as AddressInfo).port);
  proxyUrl = url.href;
});

afterAll(async () => {
  await closeDb();
  vi.unstubAllEnvs();
  sockets.forEach((socket) => socket.destroy());
  await new Promise((resolve) => proxy.close(resolve));
});

async function start(prepare: "true" | "false") {
  await closeDb();
  vi.stubEnv("DATABASE_URL", proxyUrl);
  vi.stubEnv("DB_PREPARE", prepare);
  pipelined = 0;
  return getSql();
}

/** 40 at once on 10 connections, half with a parameter; returns the numbers that came back. */
async function forty() {
  const sql = getSql();
  const rows = await Promise.all(
    Array.from({ length: 40 }, (_, i) =>
      i % 2
        ? sql<{ n: number }[]>`select ${i}::int as n`
        : sql.unsafe<{ n: number }[]>(`select ${i} as n`),
    ),
  );
  return rows.map(([row]) => row?.n);
}

const wanted = Array.from({ length: 40 }, (_, i) => i);

describe("behind a transaction mode pooler", () => {
  test("no query is pipelined, on new connections or on open ones", async () => {
    await start("false");
    expect(await forty()).toEqual(wanted);
    expect(await forty()).toEqual(wanted);
    expect(pipelined).toBe(0);
  });

  test("transactions still work, beside other queries", async () => {
    const sql = await start("false");
    const inside = () =>
      sql.begin("isolation level repeatable read read only", async (tx) => {
        const [a, b] = await Promise.all([tx`select 1 as n`, tx`select ${2}::int as n`]);
        return [a[0]?.n, b[0]?.n];
      });
    const date = query`select date '2026-01-02' as d`;
    const [numbers, results, dates] = await Promise.all([
      forty(),
      Promise.all(Array.from({ length: 8 }, inside)),
      getDb().transaction((tx) => tx.execute(date)),
    ]);
    expect(numbers).toEqual(wanted);
    expect(results).toEqual(Array.from({ length: 8 }, () => [1, 2]));
    expect([...dates]).toEqual([...(await getDb().execute(date))]);
    expect(pipelined).toBe(0);
  });

  test("with prepared statements the client pipelines as before", async () => {
    await start("true");
    expect(await forty()).toEqual(wanted);
    expect(pipelined).toBeGreaterThan(0);
  });
});
