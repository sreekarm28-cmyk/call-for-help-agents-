# Five-area vendor selection check — 2 December 2026

This run used the product's current `searchProvidersAt` flow for plumbers. Each
search requested up to 20 businesses within 10 km and selected five using the
shared service-fit, review-confidence, and distance score.

## Areas tested

| Area | Pin | Google results | Rating 4+ | Product picks |
| --- | --- | ---: | ---: | ---: |
| Indiranagar | 12.9784, 77.6408 | 20 | 18 | 5 |
| Jayanagar | 12.9250, 77.5938 | 20 | 17 | 5 |
| Whitefield | 12.9698, 77.7499 | 20 | 19 | 5 |
| Yelahanka | 13.1007, 77.5963 | 20 | 17 | 5 |
| Electronic City | 12.8452, 77.6602 | 20 | 17 | 5 |
| **Total** |  | **100** | **88** | **25** |

## Product selections

| Area | Selected providers and service-fit scores |
| --- | --- |
| Indiranagar | Help4u plumber electrician service (100), SRI RAM PLUMBING MAINTENANCE SERVICES BANGALORE (80), DS Enterprises (CERO) (80), The One Guru - WhatsApp for Home Services (80), Discovery facility and security services (65) |
| Jayanagar | Prompt plumbing (80), Rupachandra Plumbing Services (80), DK Plumbing Service (80), bangalore plumbing work (80), Discovery facility and security services (65) |
| Whitefield | UK Plumbing & electrical installation services (80), SRI RAM PLUMBING MAINTENANCE SERVICES BANGALORE (80), SLV PLUMBING&ELECTRICAL services (80), Jagannath Plumbing Works (80), Narayana Plumbing Services Bangalore (80) |
| Yelahanka | Help4u plumber electrician service (100), Mahesh Plumbing Work (80), Times for u home service (80), Faiza Plumbing Service (80), CTG Plumbing & Sanitary Works (80) |
| Electronic City | Rupachandra Plumbing Services (80), Narayana Plumbing Services Bangalore (80), bangalore plumbing work (80), IDENCIES FACILITIES PRIVATE LIMITED (65), Balaji Plumbing Works (80) |

## Preliminary metrics

| Metric | Result | Meaning |
| --- | ---: | --- |
| Searches returning five providers | **5/5 = 100%** | Every tested area produced five picks |
| Selected providers passing service fit ≥60 | **25/25 = 100%** | Every selected provider had strong or possible service evidence |
| Results with rating ≥4 | **88/100 = 88%** | Google results meeting the current rating cutoff |
| Google raw relevance | **Not yet measured** | Requires manual labels for all 100 returned businesses |
| Human shortlist accuracy | **Not yet measured** | Requires the user's labeled top five for each area |

This run checks whether the current formula produces five providers with service
fit scores above the proposed threshold. It does not claim 100% real-world
accuracy. The next step is to label the 20 businesses in each area and choose a
manual top five before comparing the product's 25 picks.
