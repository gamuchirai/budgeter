import { getFirestore } from 'firebase-admin/firestore';
import { onCall } from 'firebase-functions/v2/https';
import {
  handleCreateHousehold,
  handleJoinHouseholdByCode,
  handleRemoveMember,
  handleRotateInviteCode,
} from './handlers.js';

export const createHousehold = onCall((request) =>
  handleCreateHousehold(getFirestore(), request.auth?.uid, request.data),
);

export const joinHouseholdByCode = onCall((request) =>
  handleJoinHouseholdByCode(getFirestore(), request.auth?.uid, request.data),
);

export const rotateInviteCode = onCall((request) =>
  handleRotateInviteCode(getFirestore(), request.auth?.uid, request.data),
);

export const removeMember = onCall((request) =>
  handleRemoveMember(getFirestore(), request.auth?.uid, request.data),
);
