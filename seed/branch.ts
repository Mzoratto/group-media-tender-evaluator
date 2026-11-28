import pg from "pg";

/** Which Neon branch a connection is on (null when the database is not a Neon branch). The URL is never printed. */
export async function branchOf(url: string): Promise<string | null> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query<{ id: string | null }>("select current_setting('neon.branch_id', true) as id");
    return rows[0]?.id || null;
  } finally {
    await client.end();
  }
}
