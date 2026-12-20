import type { NextFunction, Request, Response } from 'express'
import { DEMO_USER } from '../config/demoUser.js'
import type { Db } from '../db/pool.js'
import { AppError } from '../errors.js'

declare global {
  namespace Express {
    interface Request {
      user: { id: string }
    }
  }
}

/**
 * AUTH IS STUBBED. Every request acts as the one seeded demo user.
 * Real login later replaces this file only: routes just read req.user.id.
 */
export const createCurrentUser = (db: Db) =>
  async function currentUser(req: Request, _res: Response, next: NextFunction) {
    const { rows } = await db.query('SELECT id FROM users WHERE id = $1', [DEMO_USER.id])
    if (!rows[0]) {
      throw new AppError(500, 'NO_DEMO_USER', 'Demo user missing. Run "npm run seed".')
    }
    req.user = { id: rows[0].id }
    next()
  }
