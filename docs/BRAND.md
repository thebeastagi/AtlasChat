# AtlasChat — Brand

AtlasChat uses **The Beast** brand identity (thebeastagi.com). Tokens are the
canonical set from the One Beast UX system and are vendored verbatim in
[`src/brand/tokens.css`](../src/brand/tokens.css).

## Direction: "The Forge"

Ember accents on an abyss background — the only light in the room is the fire.
Confident, grounded, engineer-first voice. No hype, no "revolutionizing." Every
claim is falsifiable; the product surfaces evidence (open weights, reasoning
traces, provenance) rather than promises.

## Tokens (source of truth: `beast-tokens.css`)

- Surfaces: `--bg #0a0a0f`, `--panel #12121c`, raised `--panel-2 #171725`.
- Text: `--text #e8e8ee`, `--muted #9a9aab`.
- Accents: `--accent #ff5a3c`, `--accent2 #ff8a3c`, `--accent3 #ff3c5a`;
  gradient `linear-gradient(100deg,#ff8a3c,#ff5a3c,#ff3c5a)`.
- Status: OK `--ok #4ECDC4` (used for the live-endpoint dot + Verify success).
- Type: **Space Grotesk** (display), **Inter** (body), **JetBrains Mono** (data).
- Mark: the wolf-head favicon (`public/favicon.svg`), shared with the fleet.

## Naming

Wordmark: **Atlas** + ember-gradient **Chat**. Co-branded "Served by ATLAS ·
The Beast." Working tagline: *"Chat with a 32B reasoning model on our own stack.
Open weights. Verifiable answers."*

## Open question (with the marketing/brand owner)

A brand consultation was sent to the fleet's brand owner (beast-writer / TASK
#71) to confirm: (1) "The Forge" is the final adopted direction, (2) the
preferred AtlasChat wordmark + co-brand lockup, (3) an approved header logo
asset, (4) the tagline, (5) in-product microcopy tone. This build applies the
**live-site canonical tokens** in the meantime; fold in guidance when it lands.
