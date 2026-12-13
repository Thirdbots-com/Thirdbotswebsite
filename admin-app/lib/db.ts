/* eslint-disable @typescript-eslint/no-explicit-any -- database rows are untyped JSON-like records */
import { neon, type NeonQueryFunction } from '@neondatabase/serverless';

let client: NeonQueryFunction<false, false> | null = null;

/** The Neon client, created on first use so builds don't need DATABASE_URL. */
export function db() {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not set');
    client = neon(url);
  }
  return client;
}

type Row = Record<string, any>;

/** Tagged-template SQL. Values are always sent as parameters, never pasted into the text. */
export function sql(strings: TemplateStringsArray, ...values: unknown[]): Promise<Row[]> {
  return db()(strings, ...values) as unknown as Promise<Row[]>;
}
