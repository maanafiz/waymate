import { Router } from 'express'
import { requestSignal } from '../../core/http/requestSignal.js'
import type { PlaceProvider } from '../../providers/placeProvider.js'
import { placeSearchRequest, placeSearchResponse } from './places.schemas.js'

/** Real places for what the user typed. Body: { text, near? }. Returns { places, source }; places is empty when nothing matches. */
export function createPlacesRouter({ placeProvider }: { placeProvider: PlaceProvider }) {
  const router = Router()
  router.post('/search', async (req, res) => {
    const places = await placeProvider.searchPlaces(placeSearchRequest.parse(req.body), requestSignal(req, res))
    res.json(placeSearchResponse.parse({ places, source: placeProvider.source }))
  })
  return router
}
