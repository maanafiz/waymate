import { Router, type RequestHandler, type Response } from 'express'
import type { z } from 'zod'
import { requestSignal } from '../../core/http/requestSignal.js'
import type { TripsService } from './trips.service.js'
import {
  createTripBody,
  idParam,
  listQuery,
  patchTripBody,
  replaceTripBody,
  stopParams,
  tripDetail,
  tripList,
} from './trips.schemas.js'

/** Validate what we send, too: a bug can't leak a wrong shape to the client. */
const send = <T extends z.ZodType>(res: Response, schema: T, data: unknown, status = 200) =>
  res.status(status).json(schema.parse(data))

export function createTripsRouter({ trips, createLimit }: { trips: TripsService; createLimit: RequestHandler }) {
  const router = Router()

  router.post('/', createLimit, async (req, res) => {
    const body = createTripBody.parse(req.body)
    const { trip, created } = await trips.createTrip(req.user.id, body, requestSignal(req, res))
    send(res, tripDetail, trip, created ? 201 : 200)
  })

  // Starts the trip Mate planned in a chat: the same body as a new trip. The chat keeps its plan until they arrive.
  router.post('/:id/start', createLimit, async (req, res) => {
    const { id } = idParam.parse(req.params)
    const body = createTripBody.parse(req.body)
    const { trip, created } = await trips.createTrip(req.user.id, body, requestSignal(req, res), id)
    send(res, tripDetail, trip, created ? 201 : 200)
  })

  router.get('/', async (req, res) => {
    const q = listQuery.parse(req.query)
    send(res, tripList, await trips.listTrips(req.user.id, q.limit, q.cursor, q.include === 'legs'))
  })

  router.get('/:id', async (req, res) => {
    const { id } = idParam.parse(req.params)
    send(res, tripDetail, await trips.getTripDetail(req.user.id, id))
  })

  router.put('/:id', async (req, res) => {
    const { id } = idParam.parse(req.params)
    const body = replaceTripBody.parse(req.body)
    send(res, tripDetail, await trips.replaceTrip(req.user.id, id, body, requestSignal(req, res)))
  })

  router.patch('/:id', async (req, res) => {
    const { id } = idParam.parse(req.params)
    send(res, tripDetail, await trips.patchTrip(req.user.id, id, patchTripBody.parse(req.body)))
  })

  router.post('/:id/stops/:stopId/arrive', async (req, res) => {
    const { id, stopId } = stopParams.parse(req.params)
    send(res, tripDetail, await trips.markArrived(req.user.id, id, stopId))
  })

  router.delete('/:id', async (req, res) => {
    const { id } = idParam.parse(req.params)
    await trips.softDeleteTrip(req.user.id, id)
    res.status(204).end()
  })

  router.post('/:id/restore', async (req, res) => {
    const { id } = idParam.parse(req.params)
    send(res, tripDetail, await trips.restoreTrip(req.user.id, id))
  })

  return router
}
