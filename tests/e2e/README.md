# AtlasChat E2E (Playwright)

End-to-end suite for AtlasChat. Targets the **live** deployment by default; point it
anywhere with `BASE_URL`.

```bash
cd tests/e2e
npm install
npx playwright install chromium webkit    # browsers (skip if shared /ms-playwright)
npm test                                   # all projects: chromium, webkit, mobile-chrome
npm run test:chromium                      # one browser
BASE_URL=http://localhost:8787 npm test    # against `wrangler dev`
npm run report                             # open HTML report
```

## Coverage

| Spec | What it checks |
|------|----------------|
| `01-smoke` | HTTP 200, title/brand "AtlasChat", tagline, model card, assets, no console errors |
| `02-chat` | Live chat: prompt → SSE stream → **non-empty** answer (#168 reserve), reasoning panel collapsible, Verify badge |
| `03-history` | Local-first IndexedDB persistence across reload; no sync without explicit session |
| `04-hardening` | Input cap 413, 400s, rate-limit 429 (no 5xx/hang), error contract, secret scan, CORS, security-header snapshot |
| `05-responsive` | Mobile viewport, no horizontal overflow |
| `06-a11y` | axe-core serious/critical pass (chromium) |

## Notes

- **Serial / gentle by design** (`workers: 1`) — the backend is a single serialized A100
  and the API is per-IP rate-limited (30/60s). Do not bump parallelism against live.
- `02-chat` hits the **real 32B backend**. If the ATLAS tunnel is down it returns
  `502 upstream_error` (CF error 1033) and these tests fail loudly — that is intentional,
  "chat works" is the launch gate.
- CI-ready: emits `results.json` + `playwright-report/`.
