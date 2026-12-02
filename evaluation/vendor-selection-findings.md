# Vendor selection evaluation — 1 December 2026

## Baseline: plumber search

One live run on the local Vendor selection page returned 20 Google businesses.
These are the user's review labels, not verified evidence that a business will
accept a plumbing job. Use the same confirmed location pin and requested trade
when comparing a later ranking version. Download the page's JSON review if the
full 20 listings and labels need to be preserved; the page holds them only in
browser memory.

| Measure | Baseline |
| --- | ---: |
| Google businesses labeled relevant | 14/20 (70%) |
| Product picks labeled relevant | 3/5 (60%) |
| Product picks labeled unclear | 2/5 |
| Product picks shared with user's five | 2/5 (40%) |
| Product coverage | 5/5 |

User's five, in order: DK Plumbing Service; Yuktha Enterprises (Jaquar service
centre); OGO Services; Prompt plumbing; Rupachandra Plumbing Services.

Product's five, in order: DK Plumbing Service; Sree Balaji Traders; KRISHNA
HARDWARE & ELECTRICALS; KLM Construction; Rupachandra Plumbing Services.

## Why this shortlist was weak

1. `search-providers.ts` treats `plumber` in *any* Google type as a full service
   match. It does not distinguish a primary plumbing business from a hardware
   store or general contractor with plumbing as a secondary type. KRISHNA was
   labeled unclear (primary type `hardware_store`); KLM was labeled unclear
   (primary type `general_contractor`). These are uncertain, not proven wrong.
2. `filter-providers.ts` puts every candidate within 5 km ahead of every
   candidate outside 5 km. KLM (3.9 km, 5.0 stars, **1 review**) therefore
   outranked Prompt plumbing (7.2 km, 4.9 stars, **405 reviews**). KRISHNA
   (4.2 km, 4.8 stars, 10 reviews) also entered ahead of stronger distant
   plumbing listings. The hard distance group, not trust in KLM's 5 stars,
   explains its selection.
3. There is no minimum review count. The rating smoothing formula reduces the
   influence of one review, but the hard 5 km preference is applied before the
   smoothed rating, so it cannot protect this case.

## Ranking change to evaluate next

Keep necessary eligibility checks: within 10 km, a usable phone number, not
closed, and no duplicate place or phone. Remove the hard 5 km priority.
Give clear plumbing evidence a strong *ranking preference*, while allowing
genuine multi-service businesses; a primary type alone must not be a hard
requirement. Consider rating together with review count so a one-review 5.0
rating has low confidence. Let distance improve rank gradually when candidates
are otherwise comparable. Rank the eligible pool and take the best five.

The user's suggested one-by-one comparison is a valid way to maintain a top-five
list, but it needs the same clear definition of “better” as sorting the pool.
Do not choose weights from this one run alone. First implement a transparent
ranking rule, then repeat the blinded manual labeling on several locations and
both plumber and electrician searches. Compare shortlist relevance, unclear
picks, user overlap, coverage, and distance; ensure the new rule does not reject
legitimate multi-service shops such as Yuktha merely for a secondary Google
type. No ranking code was changed as part of this note.

## Offline calculation: proposed rating and distance formula

Calculated from the 20 businesses displayed in the same evaluation page, using
their shown rating, review count, distance, and phone availability. The product
now uses the shared combined ranking implementation.

`B = (reviews × rating + 20 × 4) / (reviews + 20)`

`score = 100 × [0.85 × clamp((B − 3) / 2, 0, 1) + 0.15 × (1 − distance_km / 10)]`

With the current 10 km, phone, and rating ≥ 4 checks, the proposed top five are:

| Rank | Business | Score | User label | User top five? |
| ---: | --- | ---: | --- | --- |
| 1 | DK Plumbing Service | 90.32 | Relevant | Yes |
| 2 | Prompt plumbing | 83.15 | Relevant | Yes |
| 3 | Rupachandra Plumbing Services | 80.34 | Relevant | Yes |
| 4 | UNIVERSAL TRADING CO. | 76.96 | Relevant | No |
| 5 | OGO Services | 76.52 | Relevant | Yes |

Yuktha Enterprises scores 73.66 and ranks seventh, below Quikworker Services
(75.49). The formula therefore has **5/5 user-labeled relevant** picks and
**4/5 overlap** with the user's choices, compared with the baseline product's
3/5 and 2/5. UNIVERSAL TRADING CO. has `hardware_store` as its primary Google
type. Its user label is relevant, but the listing alone does not prove it will
send a plumber. A service-fit rule still needs to be evaluated separately.
These numbers are one-run evidence, not a validated overall accuracy estimate.

## Offline calculation: service fit plus review and distance

Applied proposed service-fit points to the same displayed listings. Examples:
100 for primary `plumber` plus plumbing in the name; 80 for primary `plumber`
with a general name; 65 for Yuktha (secondary `plumber`, service-centre name);
25 for a hardware or electrical business with only secondary `plumber`; 30
for KLM Construction. These are human-assigned starter points, not verified
service probabilities. For each eligible listing:

`combined = 0.40 × service_fit + 0.60 × review_distance_score`

| Rank | Business | Service fit | Review/distance | Combined | User top five? |
| ---: | --- | ---: | ---: | ---: | --- |
| 1 | DK Plumbing Service | 100 | 90.32 | 94.19 | Yes |
| 2 | Prompt plumbing | 100 | 83.15 | 89.89 | Yes |
| 3 | Rupachandra Plumbing Services | 100 | 80.34 | 88.20 | Yes |
| 4 | OGO Services | 80 | 76.52 | 77.91 | Yes |
| 5 | Banashankari Plumbing and Engineering Works | 100 | 61.62 | 76.97 | No |
| 6 | Yuktha Enterprises (Jaquar service centre) | 65 | 73.66 | 70.19 | Yes |

Against this user's labels, combined scoring also yields **5/5 relevant** and
**4/5 overlap**, just like the review/distance-only proposal. It replaces
UNIVERSAL TRADING CO. (primary `hardware_store`) with Banashankari Plumbing,
but still excludes the user's Yuktha pick. The 40% service-fit weight and
Yuktha's 65 points cause that outcome. The review/distance component alone
favours Yuktha over Banashankari.

## Aggregate product evaluation

The user has tested 15 searches across different locations.
The reported aggregate results are recorded here as approximate until the exact
downloaded run counts are added.

| Measure | Reported result | Meaning |
| --- | ---: | --- |
| Final vendor-selection accuracy | **73/75 = 97.33%** | 75 expected vendor selections across 15 searches, with 2 missed |
| Final shortlist coverage | **15/15 = 100%** | Each test had five expected vendor slots; two individual selections were missed |
| Google raw relevance | **approximately 73% across 15 searches** | How many of Google's larger candidate pool were labeled relevant |

Final vendor-selection accuracy measures individual selected providers. Final
shortlist coverage measures whether each test produced its five expected slots.
Google raw relevance measures the full search pool before product ranking.
These metrics answer different questions and should remain separate.

For the final report, record the exact numerator and denominator for each metric.
Download each Vendor selection JSON review so the aggregate can be reproduced.
