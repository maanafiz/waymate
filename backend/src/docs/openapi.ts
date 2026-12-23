import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi'
import { z } from 'zod'
import { chatReply, chatRequest } from '../modules/agent/agent.schemas.js'
import { conversationParam, deletedData } from '../modules/privacy/privacy.schemas.js'
import { placeSearchRequest, placeSearchResponse } from '../modules/places/places.schemas.js'
import { routePreview, routePreviewRequest } from '../modules/routing/routing.schemas.js'
import {
  createTripBody,
  idParam,
  listQuery,
  patchTripBody,
  replaceTripBody,
  stopParams,
  tripDetail,
  tripList,
} from '../modules/trips/trips.schemas.js'

// The API contract, built from the same zod schemas the routes validate with, so the docs cannot drift
// from the code. Only the response examples and the error lists are written here.

const errorBody = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
})

const json = <T extends z.ZodType>(schema: T, example?: unknown) => ({
  'application/json': { schema, ...(example === undefined ? {} : { example }) },
})

const err = (description: string, code: string, message: string) => ({
  description,
  content: json(errorBody, { error: { code, message } }),
})

const validation = err('The request is not valid. details.issues names each bad field.', 'VALIDATION_ERROR', 'Invalid request: to.lat')
const rateLimited = err('Too many requests from this user.', 'RATE_LIMITED', 'Too many requests, slow down')
const notFound = err('No such trip for this user.', 'NOT_FOUND', 'Trip not found')
const noRoute = err('No driving route exists between the places.', 'NO_ROUTE', 'No driving route found')
const tripFinished = err('The trip is already finished.', 'TRIP_FINISHED', 'Trip is already completed')
const upstream = {
  502: err('The provider sent a bad answer. Not retryable.', 'PROVIDER_BAD_RESPONSE', 'An upstream service is not available right now'),
  503: err('The provider is unavailable. details.retryable is true.', 'PROVIDER_UNAVAILABLE', 'An upstream service is not available right now'),
  504: err('The provider timed out. details.retryable is true.', 'PROVIDER_TIMEOUT', 'An upstream service is not available right now'),
}

// ---------- examples ----------

const from = { label: 'Current location', lat: 47.5727, lng: -52.7332, gps: true }
const stop = { label: 'Signal Hill', lat: 47.5701, lng: -52.6814 }
const to = { label: "St. John's Airport", lat: 47.6186, lng: -52.7519 }
const step = { instruction: 'Turn left onto Logy Bay Rd', maneuver: 'left', street: 'Logy Bay Rd', distanceM: 850, minutes: 1.4, pathIndex: 0 }
const path = [
  { lat: 47.5727, lng: -52.7332 },
  { lat: 47.5701, lng: -52.6814 },
  { lat: 47.6186, lng: -52.7519 },
]

const tripRequestExample = { from, stops: [stop], to, arriveBy: '18:30' }

const previewExample = {
  origin: { label: 'Current location', lat: 47.5727, lng: -52.7332 },
  legs: [
    { label: 'Signal Hill', distanceKm: 6.2, minutes: 11, stop, steps: [step] },
    { label: "St. John's Airport", distanceKm: 9.8, minutes: 14, stop: to, steps: [step] },
  ],
  path,
  totalKm: 16,
  totalMinutes: 25,
  source: 'google',
}

const tripId = '3f0c2b1e-8a4d-4c55-9b1a-2d6f7e8a9b10'
const tripExample = {
  id: tripId,
  name: "St. John's Airport",
  date: '2026-12-20',
  departedAt: '14:05',
  km: 16,
  minutes: 25,
  from: 'Current location',
  to: "St. John's Airport",
  status: 'in_progress',
  arriveBy: '18:30',
  origin: { label: 'Current location', lat: 47.5727, lng: -52.7332, gps: true },
  legs: [
    {
      id: '7a1d9e44-3c2b-4f6a-8d10-5b9c0e1f2a33',
      label: 'Signal Hill',
      kind: 'stop',
      distanceKm: 6.2,
      minutes: 11,
      stop,
      steps: [step],
      arrivedAt: null,
    },
  ],
  path,
  routeSource: 'google',
  endedAt: null,
  createdAt: '2026-12-20T17:35:00.000Z',
}

const tripListExample = {
  trips: [
    {
      id: tripId,
      name: "St. John's Airport",
      date: '2026-12-20',
      departedAt: '14:05',
      km: 16,
      minutes: 25,
      from: 'Current location',
      to: "St. John's Airport",
      status: 'completed',
    },
  ],
  total: 1,
  nextCursor: null,
}

// ---------- the document ----------

export function buildOpenApiDocument() {
  const registry = new OpenAPIRegistry()

  registry.registerPath({
    method: 'get',
    path: '/api/health',
    tags: ['Health'],
    summary: 'Liveness check',
    description: 'Always answers 200 while the server process is running. It does not check the database or any provider.',
    responses: {
      200: { description: 'The server is running.', content: json(z.object({ status: z.literal('ok') }), { status: 'ok' }) },
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/chat',
    tags: ['Chat'],
    summary: 'Send Mate a message',
    description:
      'Mate can search real places (also along the way to a destination), ask which one you mean, work out drive and arrival times and show a trip to start. It keeps the trip it is planning for each conversation, but never starts one: a `trip-plan` part carries the `tripId` that `POST /api/trips/{id}/start` takes. `conversationId` is a uuid chosen by the client and reused for the whole conversation; the server keeps what was said and the names of places shown, and sends the model the last 10 messages. A failed turn is not saved, so it can be sent again. Limited to 20 requests a minute per user.\n\nOptional in the request: `location` (where the user is), `now` (their local time with its offset) and `places` (the `places` of the last reply).\n\nThe reply is streamed as Server-Sent Events: `status` events `{ text }` saying what Mate is doing, then one `done` with the whole reply. A failure before the first event is an ordinary error response; after it, an `error` event `{ code, message, destination? }`. `destination` is the place they were going to, sent when the turn had got as far as a route. A turn has 25 seconds, at most 6 model calls and 8 searches and routes.\n\nA reply is a list of `parts` (`text`, `place-choices` with up to 9 questions, each with at most 5 places to tap or, with `about`, an answer to type, or `trip-plan`), plus `places` (up to 10) to send back next time, so they can be used without searching again. `trip-plan` holds the trip `request` and, when `now` was sent and the route could be checked, `arrival` `{ at, stopMinutes, spareMinutes?, lateMinutes? }`, worked out for leaving now. `spareMinutes` or `lateMinutes` comes with an `arriveBy` time, which means its next occurrence within 12 hours. Stop times are estimates unless the person gave them.',
    request: {
      body: { required: true, content: json(chatRequest, {
          conversationId: '5e0c7a52-9d1b-4d0e-8f43-7b2a1c9e6f10',
          message: 'I need to get to the mall before 4:30',
          location: { lat: 47.5727, lng: -52.7332 },
          now: '2026-12-21T14:05:00-03:30',
        }),
      },
    },
    responses: {
      200: {
        description: "Mate's reply, as an event stream. The schema of the `done` event is the whole reply.",
        content: {
          'text/event-stream': {
            schema: chatReply,
            example: 'event: status\ndata: {"text":"Searching for places…"}\n\nevent: done\ndata: {"parts":[{"type":"text","text":"Which mall do you mean?"}]}\n\n',
          },
        },
      },
      400: validation,
      429: rateLimited,
      502: upstream[502],
      503: err('The model is unavailable, or no AI key is set (code CHAT_UNAVAILABLE).', 'PROVIDER_UNAVAILABLE', 'Mate is not available right now'),
      504: err('The model did not start answering within 10 seconds, or the turn took more than 25. details.retryable is true.', 'PROVIDER_TIMEOUT', 'Mate took too long to answer'),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/places/search',
    tags: ['Places'],
    summary: 'Find real places for typed text',
    description:
      'Returns up to 5 places from the place provider, with `distanceM` filled in when `near` is sent. `places` is empty when nothing matches. Places are never invented.',
    request: {
      body: { required: true, content: json(placeSearchRequest, { text: 'Avalon Mall', near: { lat: 47.5727, lng: -52.7332 } }) },
    },
    responses: {
      200: {
        description: 'The matching places and which provider they came from.',
        content: json(placeSearchResponse, {
          places: [
            { placeId: 'ChIJexample', name: 'Avalon Mall', address: "48 Kenmount Rd, St. John's, NL", lat: 47.5578, lng: -52.7391, distanceM: 1900 },
          ],
          source: 'google',
        }),
      },
      400: validation,
      429: rateLimited,
      ...upstream,
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/routes/preview',
    tags: ['Routes'],
    summary: 'Work out a route without saving it',
    description:
      'Every place carries coordinates; the server never looks a place up by name. Also used for rerouting: send the current position as `from` and only the stops not yet reached. Limited to 30 requests a minute per user.',
    request: { body: { required: true, content: json(routePreviewRequest, tripRequestExample) } },
    responses: {
      200: { description: 'Legs, turn-by-turn steps and the full path.', content: json(routePreview, previewExample) },
      400: validation,
      422: noRoute,
      429: rateLimited,
      ...upstream,
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/trips',
    tags: ['Trips'],
    summary: 'Add a trip',
    description:
      'Computes the route and saves the trip. `clientRequestId` is a new uuid per "add trip" action, reused on every retry, so a retry never creates a second trip: the first call answers 201, a repeat answers 200 with the same trip.',
    request: {
      body: {
        required: true,
        content: json(createTripBody, { ...tripRequestExample, clientRequestId: '0b6f1c3a-52de-4a9e-9a77-1f2e3d4c5b6a', name: 'Airport run' }),
      },
    },
    responses: {
      201: { description: 'The trip was created.', content: json(tripDetail, tripExample) },
      200: { description: 'This clientRequestId was already used for the same trip; the saved trip is returned.', content: json(tripDetail, tripExample) },
      400: validation,
      409: err('This clientRequestId was already used for a different trip.', 'IDEMPOTENCY_KEY_REUSED', 'clientRequestId was already used with a different trip'),
      422: noRoute,
      429: rateLimited,
      ...upstream,
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/trips/{id}/start',
    tags: ['Trips'],
    summary: 'Start the trip Mate planned',
    description:
      'Starts a trip from a chat: `id` is the `tripId` of the `trip-plan` part. Takes the same body as `POST /api/trips`, computes the route and saves it onto that draft, so the planned trip becomes this trip. The same `clientRequestId` rules apply: the first call answers 201, a repeat answers 200 with the same trip.',
    request: {
      params: idParam,
      body: {
        required: true,
        content: json(createTripBody, { ...tripRequestExample, clientRequestId: '0b6f1c3a-52de-4a9e-9a77-1f2e3d4c5b6a', name: 'Avalon Mall' }),
      },
    },
    responses: {
      201: { description: 'The draft is now this trip.', content: json(tripDetail, tripExample) },
      200: { description: 'This clientRequestId was already used for the same trip; the saved trip is returned.', content: json(tripDetail, tripExample) },
      400: validation,
      404: err('There is no draft with this id: it was started already or never existed.', 'NOT_FOUND', 'Trip draft not found'),
      409: err('This clientRequestId was already used for a different trip.', 'IDEMPOTENCY_KEY_REUSED', 'clientRequestId was already used with a different trip'),
      422: noRoute,
      429: rateLimited,
      ...upstream,
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/trips',
    tags: ['Trips'],
    summary: 'Trip history, newest first',
    description:
      "Paged with `limit` (1 to 50, default 20) and `cursor` (the `nextCursor` of the previous page). `include=legs` adds each trip's origin, legs (without steps) and a small route thumbnail.",
    request: { query: listQuery },
    responses: {
      200: { description: 'One page of trips.', content: json(tripList, tripListExample) },
      400: err('A query value or the cursor is not valid.', 'BAD_CURSOR', 'Invalid cursor'),
      429: rateLimited,
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/trips/{id}',
    tags: ['Trips'],
    summary: 'One trip with its legs, steps and path',
    request: { params: idParam },
    responses: {
      200: { description: 'The trip.', content: json(tripDetail, tripExample) },
      400: validation,
      404: notFound,
      429: rateLimited,
    },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/trips/{id}',
    tags: ['Trips'],
    summary: 'Replace the plan',
    description: 'Changes the start, stops, destination or arrive time and recomputes the route. Only trips that are `in_progress` can be edited.',
    request: { params: idParam, body: { required: true, content: json(replaceTripBody, tripRequestExample) } },
    responses: {
      200: { description: 'The updated trip.', content: json(tripDetail, tripExample) },
      400: validation,
      404: notFound,
      409: err('The trip is not in progress.', 'TRIP_NOT_EDITABLE', 'Only trips that are in progress can be edited'),
      422: noRoute,
      429: rateLimited,
      ...upstream,
    },
  })

  registry.registerPath({
    method: 'patch',
    path: '/api/trips/{id}',
    tags: ['Trips'],
    summary: 'Change the name or the status',
    description: 'Send at least one of `name` or `status`.',
    request: { params: idParam, body: { required: true, content: json(patchTripBody, { status: 'completed' }) } },
    responses: {
      200: { description: 'The updated trip.', content: json(tripDetail, tripExample) },
      400: validation,
      404: notFound,
      409: tripFinished,
      429: rateLimited,
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/trips/{id}/stops/{stopId}/arrive',
    tags: ['Trips'],
    summary: 'Mark a stop as reached',
    description: "`stopId` is the `id` of one of the trip's legs.",
    request: { params: stopParams },
    responses: {
      200: { description: "The trip, with that leg's `arrivedAt` set.", content: json(tripDetail, tripExample) },
      400: validation,
      404: notFound,
      409: tripFinished,
      429: rateLimited,
    },
  })

  registry.registerPath({
    method: 'delete',
    path: '/api/trips/{id}',
    tags: ['Trips'],
    summary: 'Delete a trip (soft delete)',
    description: 'The trip disappears from history and can be brought back with the restore endpoint.',
    request: { params: idParam },
    responses: {
      204: { description: 'Deleted. No body.' },
      400: validation,
      404: notFound,
      429: rateLimited,
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/trips/{id}/restore',
    tags: ['Trips'],
    summary: 'Undo a delete',
    request: { params: idParam },
    responses: {
      200: { description: 'The restored trip.', content: json(tripDetail, tripExample) },
      400: validation,
      404: notFound,
      429: rateLimited,
    },
  })

  registry.registerPath({
    method: 'delete',
    path: '/api/chat/{conversationId}',
    tags: ['Privacy'],
    summary: 'Delete one chat for good',
    description:
      "Removes the chat's messages, its trip draft and its run records. A trip already started from it stays in history. Cannot be undone. Safe to repeat: an unknown id also answers 204.",
    request: { params: conversationParam },
    responses: {
      204: { description: 'Deleted. No body.' },
      400: validation,
      429: rateLimited,
    },
  })

  registry.registerPath({
    method: 'delete',
    path: '/api/me/data',
    tags: ['Privacy'],
    summary: 'Delete all my data for good',
    description:
      'Removes every trip (soft-deleted ones too), trip draft, chat message and run record of the current user. The account itself stays. Cannot be undone. Safe to repeat. Switched off on the public deployment while login is stubbed.',
    responses: {
      200: { description: 'How many rows were removed.', content: json(deletedData, { deleted: { trips: 4, drafts: 1, chatMessages: 12, runs: 6 } }) },
      403: err('Switched off on this server.', 'DELETE_ALL_DISABLED', 'Deleting all data is switched off on this public demo'),
      429: rateLimited,
    },
  })

  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'Waymate API',
      version: '0.1.0',
      description: [
        'REST API for the Waymate navigation app.',
        '',
        '**Authentication (assumption):** auth is stubbed. Every request under `/api` except `/api/health` acts as one seeded demo user, so there is nothing to send. Real login will replace `src/core/auth/currentUser.ts` only; routes keep reading `req.user.id`.',
        '',
        '**Errors:** every error has the shape `{ "error": { "code", "message", "details?" } }`. Responses carry an `X-Request-Id` header.',
        '',
        '**Rate limits:** 100 requests a minute per user in general, 20 new trips a minute, 30 route previews a minute, 20 chat messages a minute.',
      ].join('\n'),
    },
    servers: [{ url: '/' }],
    tags: [{ name: 'Health' }, { name: 'Chat' }, { name: 'Places' }, { name: 'Routes' }, { name: 'Trips' }, { name: 'Privacy' }],
  })
}
