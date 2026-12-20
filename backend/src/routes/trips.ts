import { Router, type Response } from 'express'
import type { z } from 'zod'
import { createTripLimit } from '../middleware/rateLimit.js'
import {
  createTripBody,
  idParam,
  listQuery,
  patchTripBody,
  replaceTripBody,
  stopParams,
  tripDetail,
  tripList,
} from '../schemas/trip.js'
import { requestSignal } from '../lib/requestSignal.js'
import { routeProvider } from '../services/currentProvider.js'
import * as trips from '../services/tripService.js'
import { getTripDetail } from '../services/tripService.js'
import { pool } from '../db/pool.js'

/** Validate what we send, too: a bug can't leak a wrong shape to the client. */
const send = <T extends z.ZodType>(res: Response, schema: T, data: unknown, status = 200) =>
  res.status(status).json(schema.parse(data))

export const tripsRouter = Router()

tripsRouter.post('/', createTripLimit, async (req, res) => {
  const body = createTripBody.parse(req.body)
  const { trip, created } = await trips.createTrip(req.user.id, body, routeProvider, requestSignal(req, res))
  send(res, tripDetail, trip, created ? 201 : 200)
})

tripsRouter.get('/', async (req, res) => {
  const q = listQuery.parse(req.query)
  send(res, tripList, await trips.listTrips(req.user.id, q.limit, q.cursor, q.include === 'legs'))
})

tripsRouter.get('/:id', async (req, res) => {
  const { id } = idParam.parse(req.params)
  send(res, tripDetail, await getTripDetail(pool, req.user.id, id))
})

tripsRouter.put('/:id', async (req, res) => {
  const { id } = idParam.parse(req.params)
  const body = replaceTripBody.parse(req.body)
  send(res, tripDetail, await trips.replaceTrip(req.user.id, id, body, routeProvider, requestSignal(req, res)))
})

tripsRouter.patch('/:id', async (req, res) => {
  const { id } = idParam.parse(req.params)
  send(res, tripDetail, await trips.patchTrip(req.user.id, id, patchTripBody.parse(req.body)))
})

tripsRouter.post('/:id/stops/:stopId/arrive', async (req, res) => {
  const { id, stopId } = stopParams.parse(req.params)
  send(res, tripDetail, await trips.markArrived(req.user.id, id, stopId))
})

tripsRouter.delete('/:id', async (req, res) => {
  const { id } = idParam.parse(req.params)
  await trips.softDeleteTrip(req.user.id, id)
  res.status(204).end()
})

tripsRouter.post('/:id/restore', async (req, res) => {
  const { id } = idParam.parse(req.params)
  send(res, tripDetail, await trips.restoreTrip(req.user.id, id))
})
