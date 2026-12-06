import { initializeApp } from 'firebase-admin/app';
import { setGlobalOptions } from 'firebase-functions/v2';
import { onRequest } from 'firebase-functions/v2/https';

initializeApp();
setGlobalOptions({ region: 'us-central1', maxInstances: 10 });

/**
 * Baseline health check endpoint for Cloud Functions v2 scaffold verification.
 * The authenticated receipt parsing proxy will be implemented in Slice 5.
 */
export const health = onRequest((_req, res) => {
  res.status(200).json({
    ok: true,
    service: 'hearth-functions',
    modelPrimaryConfigured: Boolean(process.env.GEMINI_MODEL_PRIMARY),
    modelFallbackConfigured: Boolean(process.env.GEMINI_MODEL_FALLBACK),
  });
});

export {
  createHousehold,
  joinHouseholdByCode,
  rotateInviteCode,
  removeMember,
} from './household/index.js';
