import { Router } from 'express'
import { requestSignal } from '../lib/requestSignal.js'
import { placeSearchRequest, placeSearchResponse } from '../schemas/placeSearch.js'
import { placeProvider } from '../services/currentProvider.js'

export const placesRouter = Router()

/** Real places for what the user typed. Body: { text, near? }. Returns { places, source }; places is empty when nothing matches. */
placesRouter.post('/search', async (req, res) => {
  const places = await placeProvider.searchPlaces(placeSearchRequest.parse(req.body), requestSignal(req, res))
  res.json(placeSearchResponse.parse({ places, source: placeProvider.source }))
})
