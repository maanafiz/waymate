import 'dotenv/config'
import { DEMO_USER } from '../core/auth/demoUser.js'
import { loadConfig } from '../core/config.js'
import { createPool } from '../core/db/pool.js'

// Safe to run any number of times: it updates the one demo user in place.
const pool = createPool(loadConfig())
await pool.query(
  `INSERT INTO users (id, name, email) VALUES ($1, $2, $3)
   ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email`,
  [DEMO_USER.id, DEMO_USER.name, DEMO_USER.email],
)
console.log(`Seeded demo user ${DEMO_USER.id}`)
await pool.end()
