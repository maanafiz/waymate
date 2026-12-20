import { Router } from 'express'
import { requestSignal } from '../lib/requestSignal.js'
import { placeSearchRequest } from '../schemas/placeSearch.js'
import { searchPlaces } from '../services/google/placeSearch.js'

export const placesRouter = Router()

/** Real Google places for what the user typed. Body: { text, near? }. Returns a list, empty when nothing matches. */
placesRouter.post('/search', async (req, res) => {
  const places = await searchPlaces(placeSearchRequest.parse(req.body), requestSignal(req, res))
  res.json(places)
})
