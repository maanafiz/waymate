import pg from 'pg'
import { env } from '../config/env.js'

// Return dates and times as plain strings, not JS Date objects (no time zone shifts).
pg.types.setTypeParser(1082, (v) => v) // date -> "2026-12-17"
pg.types.setTypeParser(1083, (v) => v.slice(0, 5)) // time -> "10:15"

export const pool = new pg.Pool({ connectionString: env.DATABASE_URL })
export type Db = Pick<pg.Pool, 'query'>

export async function inTransaction<T>(fn: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}
