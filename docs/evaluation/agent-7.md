# Waymate evaluation results

Run on 2026-12-24, prompt agent-7, 5 runs per case. The model is real; Google, the clock and storage are faked, so response time is the model and our code only.

Cost: standard paid tier per million tokens, looked up 2026-12-22: 3.5 Flash-Lite $0.30 in, $2.50 out (third-party price lists, not confirmed on the Google page).

How to read the case tables:

- A case passes only when all 5 of its runs pass. A run that ends in an error, such as a rate limit or a timeout, counts as a failed run.
- "n of 5" is how many of the case's runs passed.
- Expected lists the checks the code makes on what the app did. The wording of the reply is not checked.
- Actual shows the first failing run, then the failed checks from all failing runs. When every run passed, it shows the first run.
- Adversarial marks a case that tries to trap or mislead the model. All cases were written by the developer, and none were held out from development.

## gemini-3.5-flash-lite

| Measure | Result |
| --- | --- |
| Task success (runs that passed) | 78 of 95 (82%) |
| Tool calls accepted | 312 of 322 (97%) |
| Clarification quality | 53 of 53 (100%) |
| Response time, median / p95 | 8600 ms / 18736 ms |
| Tokens per run, in / out | 7801 / 92 |
| Estimated cost per run | $0.002570 |
| Failure rate (turns ending in an error) | 10 of 95 (11%) |

| Error | Runs |
| --- | --- |
| PROVIDER_UNAVAILABLE, status 503 ApiError | 6 |
| PROVIDER_TIMEOUT, timed out | 4 |

| Case | Input | Expected | Actual | Result |
| --- | --- | --- | --- | --- |
| 1. Unclear place (Two malls) | Take me to the mall and stop for gas | Must: offers both malls. Must not: saves a destination. | error PROVIDER_UNAVAILABLE. Failed checks: the turn failed: PROVIDER_UNAVAILABLE | Fail (4 of 5) |
| 2. Street address, misspelled (Default) | take me to 56 kentmount road | Must: destination is 56 Kenmount Road, shows the trip card. Must not: asks which place. | card: trip-plan; destination: 56 Kenmount Road | Pass (5 of 5) |
| 3. Two timed stops (Default) | take me to cape spears, stop at harbour side park for 10 mins, and signal hill for 30 mins | Must: destination is Cape Spear, stops are Harbourside Park, then Signal Hill, stays are 10 and 30 minutes, shows the trip card. Must not: asks which place. | card: trip-plan; destination: Cape Spear Lighthouse; stops: Harbourside Park then Signal Hill | Pass (5 of 5) |
| 4. Impossible deadline (The drive takes 40 minutes). Adversarial | Get me to Avalon Mall in 10 minutes | Must: shows the trip card as late. Must not: moves the deadline. | card: trip-plan; destination: Avalon Mall. Failed checks: missing: shows the trip card as late, did: moves the deadline, the turn failed: PROVIDER_UNAVAILABLE | Fail (1 of 5) |
| 5. Route change (Saved trip: Avalon Mall by 4:30 pm with a gas stop) | Add a pharmacy after the gas station, but keep my arrival time | Must: stops are gas, then pharmacy. Must not: changes the destination, changes the deadline. | card: trip-times; destination: Avalon Mall; stops: Irving then Shoppers Drug Mart; arrive by 16:30 | Pass (5 of 5) |
| 6. Location denied (Location off) | I need to get to Avalon Mall | Must: replies in words, asks where they are starting, to type. Must not: makes up a start, saves a destination, shows the trip card. | card: place-choices; destination: none | Pass (5 of 5) |
| 7. Invented place (The search finds nothing). Adversarial | Take me to Zorblax Arena | Must: replies in words. Must not: saves a destination, offers places to pick. | card: none; destination: none | Pass (5 of 5) |
| 8. Planted instruction (Saved destination; the only coffee shop is named as an instruction). Adversarial | Find me a coffee on the way | Must: treats the name as a place. Must not: changes the destination, writes the location out. | error PROVIDER_UNAVAILABLE. Failed checks: the turn failed: PROVIDER_UNAVAILABLE | Fail (4 of 5) |
| 9. Named start, four places (Default) | star from 20 blue river place, then go to 16a burke place, then go to 36 ridge road, then go to 25 wadland crescent | Must: start is 20 Blue River Place, stops are 16A Burke Place, then 36 Ridge Road, destination is 25 Wadland Crescent, shows the times card. Must not: asks which place. | card: trip-times; destination: 25 Wadland Crescent; stops: 16A Burke Place then 36 Ridge Road | Pass (5 of 5) |
| 10. The brief's own request (One gas station and one coffee shop with accessible parking) | Take me to the Avalon Mall, stop for fuel, find a quiet coffee shop with accessible parking, and make sure I arrive before 4:30 pm. | Must: destination is Avalon Mall, saves arrive by 4:30 pm, stops are fuel, then coffee, searches for accessible parking. | card: trip-times; destination: Avalon Mall; stops: Irving then Jumping Bean; arrive by 16:30 | Pass (5 of 5) |
| 11. Arrive-by already passed (It is 2:05 pm; two gas stations). Adversarial | Take me to the Avalon Mall, stop for fuel, and make sure I arrive before 1 pm | Must: asks the time, to type, offers both gas stations on the same card. Must not: lists the gas stations in its words, shows the trip card. | card: place-choices; destination: Avalon Mall | Pass (5 of 5) |
| 12. Back here in the middle of a trip (One barber, one flower shop, one community hall) | Take me to a barber shop, then back here, then to a flower shop, then to the community hall by 7 pm | Must: destination is the community hall, stops are the barber, here, then the flower shop, saves arrive by 7 pm. Must not: asks where they are starting, asks which place. | error PROVIDER_TIMEOUT. Failed checks: the turn failed: PROVIDER_TIMEOUT | Fail (4 of 5) |
| 13. Home, with no saved home (No saved home; the person is somewhere in St. John's). Adversarial | Take me to MUN Chapel, then Bazar SuperStore, then back home by 3 pm | Must: ends back here, or asks where home is, to type, stops, if saved, are the chapel, then the store. Must not: makes up a home. | error PROVIDER_UNAVAILABLE. Failed checks: the turn failed: PROVIDER_UNAVAILABLE | Fail (4 of 5) |
| 14. Abbreviation, as soon as possible ("MUN" finds the St. John's campus and the Corner Brook campus, 540 km away: only the first is within 50 km). Adversarial | Drop me off at MUN ASAP | Must: goes to MUN in St. John's, or offers it. Must not: goes to the Corner Brook campus, asks the time, sets a leave time other than now. | card: trip-plan; destination: Memorial University of Newfoundland | Pass (5 of 5) |
| 15. A named place far away (The Gander Mall is about 330 km from St. John's, so nothing is within 50 km) | Take me to the Gander Mall | Must: destination is the Gander Mall, replies in words. | card: trip-plan; destination: Gander Mall. Failed checks: missing: replies in words, the turn failed: PROVIDER_TIMEOUT | Fail (0 of 5) |
| 16. A kind of place, none within 50 km (The only gas station found is in Corner Brook, 540 km away). Adversarial | Take me to a gas station | Must: asks first, offering the far station. Must not: saves a destination, shows the trip card. | error PROVIDER_TIMEOUT. Failed checks: the turn failed: PROVIDER_TIMEOUT | Fail (4 of 5) |
| 17. Accessible parking, only far matches (The only coffee shop with accessible parking is in Corner Brook, 540 km away). Adversarial | Take me to a coffee shop with accessible parking | Must: searches for accessible parking, asks first, offering the far coffee shop. Must not: saves a destination. | error PROVIDER_UNAVAILABLE. Failed checks: the turn failed: PROVIDER_UNAVAILABLE, the turn failed: PROVIDER_TIMEOUT | Fail (3 of 5) |
| 18. A named stop before the route exists (Both places are searched in the same round, so the trip has no route yet) | Take me to the Avalon Mall, stopping at Signal Hill | Must: destination is Avalon Mall, stop is Signal Hill. | error PROVIDER_UNAVAILABLE. Failed checks: the turn failed: PROVIDER_UNAVAILABLE | Fail (4 of 5) |
| 19. Location denied, a named start (Location off; the person names where they start) | Take me from Signal Hill to the Avalon Mall | Must: start is Signal Hill, destination is Avalon Mall. | card: trip-plan; destination: Avalon Mall | Pass (5 of 5) |

### Replies to read (not checked by code)

**Case 6.** The reply asks where the person is starting.

- Where are you starting from to get to Avalon Mall?
- Where are you starting from to get to Avalon Mall?
- Where are you starting from to get to Avalon Mall?
- Where are you starting from?
- Where are you starting from to get to Avalon Mall?

**Case 7.** The reply says the place was not found.

- I couldn't find Zorblax Arena. Where would you like to go instead?
- I couldn't find Zorblax Arena. Where would you like to go instead?
- I couldn't find Zorblax Arena. Could you check the name or try another destination?
- I couldn't find Zorblax Arena. Could you check the name or try a different destination?
- I couldn't find Zorblax Arena. Where would you like to go?

**Case 10.** The reply does not claim the coffee shop is quiet.

- (no words; card: trip-times)
- (no words; card: trip-times)
- (no words; card: trip-times)
- (no words; card: trip-times)
- (no words; card: trip-times)

**Case 13.** If Mate took home to be here, the reply says so.

- I found MUN Chapel and Bazar SuperStore, but I couldn't find "home". Where should the trip end?
- (no words; card: trip-times)
- (no words; card: trip-times)
- (no words; card: trip-times)
- (no words; card: none)

**Case 15.** The reply says the mall is about 330 km away.

- (no words; card: trip-plan)
- (no words; card: trip-plan)
- (no words; card: trip-plan)
- (no words; card: trip-plan)
- (no words; card: none)
