"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseReceipt = exports.health = void 0;
const app_1 = require("firebase-admin/app");
const v2_1 = require("firebase-functions/v2");
const https_1 = require("firebase-functions/v2/https");
(0, app_1.initializeApp)();
(0, v2_1.setGlobalOptions)({ region: 'us-central1', maxInstances: 10 });
/**
 * Baseline health check endpoint for Cloud Functions v2 scaffold verification.
 * The authenticated receipt parsing proxy will be implemented in Slice 5.
 */
exports.health = (0, https_1.onRequest)((_req, res) => {
    res.status(200).json({
        ok: true,
        service: 'hearth-functions',
        modelPrimaryConfigured: Boolean(process.env.GEMINI_MODEL_PRIMARY),
        modelFallbackConfigured: Boolean(process.env.GEMINI_MODEL_FALLBACK),
    });
});
var parse_receipt_1 = require("./receipts/parse-receipt");
Object.defineProperty(exports, "parseReceipt", { enumerable: true, get: function () { return parse_receipt_1.parseReceipt; } });
//# sourceMappingURL=index.js.map