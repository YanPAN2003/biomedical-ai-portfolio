# Evidence handoff validator

The browser computes SHA-256 over UTF-8 canonical JSON (object keys sorted lexicographically by UTF-16 code unit, arrays kept in order, JSON primitive encoding). Every package retains the ordered evidence index and each full evidence record. The aggregate hash excludes only the package_sha256 field. This is self-checking, not identity signing or proof of scientific validity.

Current release resource fingerprints are drawn from release-verification.json; selected resources are fetched from the same origin and rehashed independently. The displayed station-to-resource edges are declared dependency mappings, not workflow execution records.

To run the desktop/mobile regression test, install Playwright and Microsoft Edge, then use:
node research/aidd/workbook-audit/test_workbook_audit.cjs

Optional environment variables: PLAYWRIGHT_MODULE, ATLAS_REPO_DOCS, ATLAS_STAGE, ATLAS_TEST_OUT. Test fixtures exist only in temporary browser profiles; test outputs include screenshots and a verification receipt. The positive and negative scenarios test actual local storage, export/import, browser Web Crypto, an independent Node hash, changed resources, and resealed artifact limitations.
