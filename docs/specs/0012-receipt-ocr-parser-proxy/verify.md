# Verify: receipt ocr & parser proxy · spec 0012 · updated 2026-12-16
_Steps derived from spec 0012 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [ ] Open Quick Add in `Expense`, `Income`, and `Loan Payment` modes -> `Scan receipt` dashed trigger (`brandTint` and `brandDashedBorder`) appears only in `Expense` -> AC-1, AC-9
- [ ] Open `TransactionDetailSheet` on an active expense -> tap `Attach receipt` or `Replace receipt` -> `ReceiptScannerModal` opens with camera capture and library import, or OS Settings card when permission is denied -> AC-1
- [ ] Scan a receipt photo, cancel/retake, or switch Quick Add off `Expense` -> draft JPEG under `receipts/draft_*.jpg` is deleted; commit saves relative `receipts/<receiptId>.jpg` in `receipts.localImageUri` and `ocrRawText = null` -> AC-2
- [ ] Scan a blank photo (`!hasText`) -> warning offers `Retake` or `Continue manually`; scan a receipt with `totalCents <= 0` -> non blocking warning offers `Retake` or `Continue manually` while keeping the photo -> AC-3
- [ ] Scan a receipt while offline or with `EXPO_PUBLIC_RECEIPT_PARSER_URL` unset -> falls back to `parseReceiptFallback` with inline offline banner -> AC-5
- [ ] Scan a foreign currency receipt (e.g. `EUR` in a `USD` household) -> `receipts` stores `EUR` total/tax, `transactions` keeps `USD`, Save stays disabled until `USD` amount is edited or confirmed -> AC-6
- [ ] Edit or delete a line item in the Quick Add receipt pill or Detail review -> line item updates without changing transaction `amountCents` or `receipts.totalCents` -> AC-7
- [ ] Open `ReceiptViewerSheet` on the scanning device vs another household device -> scanning device shows `receiptPaper` card plus local thumbnail and full screen preview; other device shows synced details plus `"Photo stored on scanning device only"` -> AC-8

## Commands
- [x] `npm run typecheck; npm run lint` → passes with zero errors → AC-9
- [x] `npm --prefix functions run typecheck; npm --prefix functions run build` → passes with zero errors → AC-4
- [x] `npx jest __tests__/features/receipts __tests__/theme/tokens.test.ts` → all receipt OCR, PII redaction, barcode preservation, regex fallback, file lifecycle, sync conflict, and UI tests pass → AC-1, AC-2, AC-3, AC-5, AC-7, AC-8, AC-9
- [x] `npm --prefix functions exec jest` → all `parseReceipt` auth, membership, payload bounds, `429` `Retry-After`, fallback, and PII free log tests pass → AC-4
- [x] Run Firebase Emulator Suite Firestore rules check against `firestore.rules` → client reads and writes to `parseRateLimits/{uid}` are denied → AC-4

## Acceptance-criteria coverage
- AC-1 covered by Quick Add mode visibility, Detail attach/replace, and permission denied Settings card steps · AC-2 covered by draft/commit/delete JPEG lifecycle and relative URI steps · AC-3 covered by ML Kit clustering, PII redaction, barcode preservation, and empty/zero warnings · AC-4 covered by `parseReceipt` Cloud Function and `parseRateLimits` Firestore rules tests · AC-5 covered by offline/timeout/error fallback steps · AC-6 covered by prefill and foreign currency confirmation steps · AC-7 covered by line item editor and atomic `attachOrReplaceReceipt` + sync conflict steps · AC-8 covered by `ReceiptViewerSheet` local thumbnail vs device only note · AC-9 covered by dark viewfinder tokens, typecheck, lint, and Jest suites.
