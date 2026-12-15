# 0012. Rationale: Receipt OCR and parser proxy

## Context

> ⚠️ Premise note: Two structural boundaries shape this feature. First, Specs `0003` and `0004` kept core household syncing and onboarding on the free Firebase Spark plan with zero Cloud Functions, whereas a server side Gemini parser proxy with `GEMINI_API_KEY` in Secret Manager requires upgrading Firebase to the pay as you go Blaze plan in production (with Local Emulator Suite and offline fallback covering development). Second, your requirement that receipt photos stay strictly on the phone and never upload or sync to the cloud conflicts with the first half of planned Slice 7 (`Receipt cloud storage & bill reminders` in `docs/scope/scope.md`), so Slice 7 should be narrowed to bill reminders only.

Hearth targets under five second expense capture, even when a family member has no cellular signal in a grocery aisle, while also letting members snap paper receipts or pick existing photos to fill merchant, date, category, tax, and line items automatically. Specs `0001`, `0003`, and `0006` already established `react-native-vision-camera`, `@react-native-ml-kit/text-recognition`, the local SQLite `receipts` table (stripping `localImageUri` and `ocrRawText` from `sync_outbox`), the mirrored `ParsedReceiptDto` types, and the placeholder slot in `QuickAddSheet` and `TransactionDetailSheet`.

Several forces pull the design in opposite directions. Receipt photos and raw OCR dumps routinely contain payment card digits, masked last four numbers, phone numbers, email addresses, and store loyalty identifiers that must not leak onto external LLM endpoints or plain local backups, yet naive digit scrubbing would erase product barcodes or dates. At the same time, an unthrottled Cloud Function exposing a paid Gemini key invites abuse or runaway retry loops, and waiting too long on a weak mobile connection breaks the fast capture promise.

If we leave the parsing boundary, redaction rules, currency mismatch behavior, sync conflict handling, and image retention lifecycle undecided, builders would have to guess how `QuickAddSheet` handles foreign receipts, whether images survive iOS container moves, how rate limits persist across serverless cold starts, and how offline fallback behaves.

## Options considered

### Option 1: On device ML Kit row clustering and PII redaction with HTTPS Cloud Function Gemini proxy and offline regex fallback

Recognize text offline using `@react-native-ml-kit/text-recognition`, cluster bounding boxes into left to right text rows, scrub sensitive payment and personal patterns locally in memory (storing `ocrRawText = null` in SQLite), and call an HTTPS `onRequest` Firebase Cloud Function (`POST /parseReceipt`) over native `fetch` with an `8000ms` `AbortController` timeout and Firestore `parseRateLimits/{uid}` tumbling quota enforcement. Automatically fall back to a deterministic local regex parser when offline, unconfigured, throttled, timed out, or on any proxy error, while keeping compressed receipt JPEGs strictly in container safe relative paths inside private local app document storage.

**Pros**:
- Keeps the Gemini API key in Firebase Secret Manager, keeps raw images and unredacted PII strictly off the network and out of SQLite, and still yields accurate structured line items and custom household category matching when online.
- Requires zero new native Firebase modules (`@react-native-firebase/functions` is avoided by using `fetch` + `getIdToken()`) and zero Drizzle SQLite migrations.
- Degrades gracefully to local regex parsing under weak cellular networks, missing backend config, or HTTP `429` limits so Expense entry never blocks.

**Cons**:
- Adds three Expo packages (`expo-image-picker`, `expo-image-manipulator`, `expo-file-system`) that require an EAS development client rebuild before testing on hardware.
- Deploying the Cloud Function proxy in production requires the Firebase Blaze plan and Secret Manager provisioning.
- Receipt photos are unavailable on other family members' phones because images stay strictly local.

### Option 2: Pure on device ML Kit and regex parsing with no Cloud Function proxy

Run `@react-native-ml-kit/text-recognition` and deterministic regex or heuristic rules entirely on the phone, removing Cloud Functions, Gemini API calls, and rate limit infrastructure completely.

**Pros**:
- Works 100% on the free Firebase Spark plan with zero server maintenance, zero API costs, and zero text ever leaving the device.
- Eliminates network latency and timeout fallback edge cases during scanning.

**Cons**:
- Struggles badly with varied international receipt layouts, multi line item descriptions, tax breakdowns, and custom user household category classification compared to Gemini structured output.
- Leaves the `functions/` `@google/genai` proxy scaffold unused and falls short of the planned Slice 5 parser accuracy goal.

### Option 3: Multimodal receipt image upload directly to Gemini in Cloud Functions

Skip on device ML Kit OCR and send the resized receipt JPEG directly to a Cloud Function calling Gemini multimodal vision, returning `ParsedReceiptDto`.

**Pros**:
- Handles crumpled, skewed, or low contrast receipts where local OCR misses columns or splits totals.
- Eliminates client side row clustering and regex pattern maintenance.

**Cons**:
- Sends unredacted receipt images (potentially containing visible card digits, signatures, or personal details) off the user's phone, violating the strict local privacy constraint.
- Fails completely when offline unless a separate local OCR fallback is built anyway, and increases mobile upload payload sizes on slow connections.

## Rationale

Option 1 fits Hearth's privacy, latency, and stack constraints best. Unlike Option 3, running ML Kit OCR and Luhn/keyword aware PII redaction on the device keeps photos on the phone and scrubs card numbers, masked PAN hints, phones, emails, and loyalty codes before leaving the device while setting `ocrRawText = null` in SQLite so unencrypted backups never hold raw receipt text. Unlike Option 2, pairing that redacted text with a Cloud Function Gemini proxy (`POST /parseReceipt`) delivers structured JSON line items and category matching against the household's real active expense categories, while an `8000ms` client timeout, server disconnect abort propagation, tight `3500ms`/`2500ms` model budgets, and deterministic regex fallback protect the under five second capture loop whenever the network or server falters.

Using an HTTPS `onRequest` endpoint with native `fetch` avoids adding `@react-native-firebase/functions` and gives direct abort control, while persisting hourly (`20`) and daily (`60`) per UID tumbling quotas in `parseRateLimits/{uid}` survives Cloud Function cold starts reliably. Storing relative `receipts/<receiptId>.jpg` paths avoids iOS sandbox container UUID breaks on updates, and resolving competing active receipts per `transactionId` inside `syncEngine` protects the partial unique index across offline multi device edits. Two installed skill updates govern exact library versions during build: per `gemini-api-dev`, legacy `gemini-2.5-*` slugs are deprecated, so `GEMINI_MODEL_PRIMARY` defaults to `gemini-4-hydrogen` and `GEMINI_MODEL_FALLBACK` defaults to `gemini-3.5-flash-lite` (verifying `@google/genai >= 3.2.0` in `functions/package.json`); meanwhile `package.json` pins `react-native-vision-camera` at `^4.7.3` (v4 `takePhoto()` API) rather than the v5 API documented in the newer `react-native-vision-camera` skill.
