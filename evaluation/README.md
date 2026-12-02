# Developer evaluations

Run `npm run evals` and open http://127.0.0.1:3003. The Location tab can load
`location-cases.json` (30 cases); the Transcript tab uses
`upload-dataset/conversations.json` and `upload-dataset/labels.json` (38 cases).

The **Vendor selection** tab runs the product's `searchProvidersAt` function for
one confirmed pin and service. Label all returned businesses as relevant,
wrong service, or unclear; choose your five before revealing the product's five.
Google relevance = relevant labels / returned businesses. Shortlist relevance =
relevant labels / product picks. Agreement = shared picks / your picks. Download
the JSON review to keep it. This calls Google but never dispatches calls or
writes provider rows to the database.

The first plumber-search result, ranking faults, and the rule to test next are
recorded in [vendor-selection-findings.md](vendor-selection-findings.md).
Across 15 searches, the user reported **73/75 = 97.33% agreement** between
product picks and their selected vendors. Google raw relevance was reported as
approximately **73%**. The individual downloaded reviews were not retained, so
these aggregates cannot currently be reproduced from this repository. This is
agreement with human picks, not verified service quality or booking success.

The latest five-area service-fit check is recorded in
[vendor-selection-five-area-2026-12-02.md](vendor-selection-five-area-2026-12-02.md).

### Five-area service-fit result · 2 December 2026

| Measure | Result |
| --- | ---: |
| Areas tested | **5** |
| Searches returning five providers | **5/5 = 100%** |
| Selected providers passing service fit ≥60 | **25/25 = 100%** |
| Google results rated 4 or above | **88/100 = 88%** |
| Human shortlist accuracy | **Not measured yet** |

Human accuracy still requires manual labels for the 20 Google results returned
for each area.

## Location result · 1 December 2026

Completed run: `28dc36c9-3fc2-4191-8db9-766a947c6700` (30/30 cases).
The evaluator used the product's address preparation and five-candidate Google
search. It compared returned candidates with each case's reference coordinate.

| Measure | Formula | What it tells us | Result |
| --- | --- | --- | ---: |
| Correct place offered within 500 m | Positive cases with a candidate within 500 m of the reference ÷ all positive cases | Could the user select the intended place? | **23/23 = 100%** |
| Any candidate returned | Cases with at least one candidate ÷ all cases | How often did Google return a usable search result? This includes invalid cases. | **24/30 = 80%** |
| Candidate for an invalid address | Negative cases with a candidate ÷ all negative cases | How often did the search offer a place despite the case's rejection label? Lower is better. | **1/7 = 14.29%** |
| No candidate for an invalid address | Negative cases with no candidate ÷ all negative cases | How often did the search reject a labeled invalid address? Higher is better. | **6/7 = 85.71%** |
| Median distance | Middle closest-candidate distance among positive cases that returned a candidate | Typical distance between an offered place and its reference point. | **0 m** |
| Average response time | Total time for 30 lookups ÷ 30 | Typical lookup wait per case. | **465 ms** |
| Technical errors | API/network failures ÷ all cases | Whether service failures affected the run. | **0/30** |

`india-edge-05` counts as a **success**: The Amaryllis was returned at the
reference coordinate. The entered Noida city still conflicts with its Delhi
address; this location score does not measure whether the UI warns about that.

`india-edge-01` accounts for the one negative case with a candidate. With the
building name missing, Google offered **H Block Road**, 1,684.6 m from the
Acacia Apartment reference. That is an ambiguous address needing user pin
confirmation, so the 14.29% figure should not be read as a wrong booking.

The 30 cases reuse ten Google residential listings. Reference points are Google
listing coordinates, so 0 m agreement does not prove exact home entrances.
The reference coordinate was used only for scoring, never for the Google search.
Older runs used a different lookup rule; compare results from version 4 runs.

Provider relevance and ranking notes are in the vendor selection reports linked
above.
