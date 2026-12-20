import pg from 'pg'
import type { Config } from '../config/env.js'

export type Pool = pg.Pool
export type Db = Pick<pg.Pool, 'query'>

const DATE_OID = 1082
const TIME_OID = 1083

/**
 * Dates and times come back as plain strings, not JS Date objects (no time zone shifts):
 * date -> "2026-12-17", time -> "10:15". Set per pool, so pg's global parsers stay untouched.
 */
const types: pg.CustomTypesConfig = {
  getTypeParser: ((oid: number, format?: 'text' | 'binary') => {
    if (oid === DATE_OID) return (v: string) => v
    if (oid === TIME_OID) return (v: string) => v.slice(0, 5)
    return pg.types.getTypeParser(oid, format)
  }) as pg.CustomTypesConfig['getTypeParser'],
}

export const createPool = (config: Pick<Config, 'DATABASE_URL'>): Pool =>
  new pg.Pool({ connectionString: config.DATABASE_URL, types })

export async function inTransaction<T>(pool: Pool, fn: (db: pg.PoolClient) => Promise<T>): Promise<T> {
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
