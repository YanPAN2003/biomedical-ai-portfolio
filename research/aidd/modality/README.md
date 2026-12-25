# Reproduce the reference modality evidence

The reference cohort is fixed to 21 brand queries. Only 19 qualifying source labels were found in this snapshot. The summaries in modality-summaries.json are manually reviewed, bilingual selections from official label sections; they are not comprehensive indication lists. Repeat runs can return updated label revisions, so review the three source-section hashes and manually revalidate summaries before updating the public data.

Run with Python 3.11+ from this folder:

1. python fetch-modality.py (latest-five openFDA labels; writes local source-review.json)
2. python build-modality.py (curated summaries and DailyMed page set-ID checks)
3. python fetch-approvals.py (Drugs@FDA exact brand/application match, original approved submission date)
4. python combine-approval.py (join FDA data and retry unresolved DailyMed pages)

The generated modality-data.json is the release candidate. The intermediate source-review.json contains raw label sections and is intentionally not committed. Live API response and section digests, exact source URLs and verification metadata are preserved in the release candidate. For browser regression, serve the published docs/works/aidd folder locally and use node test-modality.cjs with Playwright and ATLAS_BASE_URL set to that local URL (default 18737). PLAYWRIGHT_MODULE may point to an installed Playwright package.

Dates distinguish original application approval from current label effective date. This release contains existing marketed-product evidence, not candidate design, synthesis or prescribing guidance.
