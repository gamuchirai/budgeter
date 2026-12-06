"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.removeMember = exports.rotateInviteCode = exports.joinHouseholdByCode = exports.createHousehold = void 0;
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const handlers_js_1 = require("./handlers.js");
exports.createHousehold = (0, https_1.onCall)((request) => (0, handlers_js_1.handleCreateHousehold)((0, firestore_1.getFirestore)(), request.auth?.uid, request.data));
exports.joinHouseholdByCode = (0, https_1.onCall)((request) => (0, handlers_js_1.handleJoinHouseholdByCode)((0, firestore_1.getFirestore)(), request.auth?.uid, request.data));
exports.rotateInviteCode = (0, https_1.onCall)((request) => (0, handlers_js_1.handleRotateInviteCode)((0, firestore_1.getFirestore)(), request.auth?.uid, request.data));
exports.removeMember = (0, https_1.onCall)((request) => (0, handlers_js_1.handleRemoveMember)((0, firestore_1.getFirestore)(), request.auth?.uid, request.data));
//# sourceMappingURL=index.js.map