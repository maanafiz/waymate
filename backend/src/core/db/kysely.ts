import { CamelCasePlugin, Kysely, PostgresDialect, type Transaction } from 'kysely'
import type { Pool } from './pool.js'
import type { DB } from './schema.js'

/** Typed query builder over our pg pool. `DB` is generated from the migrated schema (npm run db:types). */
export type Database = Kysely<DB>
/** What write methods run on: the database itself or an open transaction. */
export type Executor = Kysely<DB> | Transaction<DB>

/**
 * Builds Kysely on an existing pool, so it shares its connections and its date/time parsers.
 * Columns are snake_case in Postgres and camelCase in TypeScript; jsonb contents are left untouched.
 */
export const createDatabase = (pool: Pool): Database =>
  new Kysely<DB>({
    dialect: new PostgresDialect({ pool }),
    plugins: [new CamelCasePlugin({ maintainNestedObjectKeys: true })],
  })
