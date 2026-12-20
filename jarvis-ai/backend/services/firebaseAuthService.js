import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import ApiError from '../utils/ApiError.js';

const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts = null;
let certsExpiresAt = 0;

const parseMaxAgeSeconds = (cacheControl = '') => {
  const match = String(cacheControl).match(/max-age=(\d+)/i);
  return match ? Number(match[1]) : 3600;
};

const fetchFirebaseCerts = async (forceRefresh = false, fetchImpl = fetch) => {
  if (!forceRefresh && cachedCerts && Date.now() < certsExpiresAt) {
    return cachedCerts;
  }

  const res = await fetchImpl(FIREBASE_CERTS_URL, {
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new ApiError(503, 'Unable to fetch Firebase verification certificates.');
  }

  const certs = await res.json();
  const maxAge = parseMaxAgeSeconds(res.headers?.get?.('cache-control'));
  cachedCerts = certs;
  certsExpiresAt = Date.now() + Math.max(60, maxAge) * 1000;
  return certs;
};

/**
 * Cryptographically verify a Firebase Auth ID token (RS256) against Google's public certs.
 */
export const verifyFirebaseIdToken = async (
  idToken,
  { projectId = env.firebaseProjectId, certsFetcher = null } = {}
) => {
  if (!idToken || typeof idToken !== 'string') {
    throw new ApiError(400, 'Firebase ID token is required.');
  }

  const decodedComplete = jwt.decode(idToken, { complete: true });
  if (!decodedComplete || !decodedComplete.header) {
    throw new ApiError(401, 'Malformed Firebase ID token.');
  }

  const { kid, alg } = decodedComplete.header;
  if (alg !== 'RS256' || !kid) {
    throw new ApiError(401, 'Invalid Firebase token header.');
  }

  const loadCerts = certsFetcher || ((refresh) => fetchFirebaseCerts(refresh));
  let certs = await loadCerts(false);
  let certPem = certs?.[kid];
  if (!certPem) {
    certs = await loadCerts(true);
    certPem = certs?.[kid];
  }

  if (!certPem) {
    throw new ApiError(401, 'Unknown Firebase signing key.');
  }

  let verified;
  try {
    const publicKey = crypto.createPublicKey(certPem);
    verified = jwt.verify(idToken, publicKey, {
      algorithms: ['RS256'],
      audience: projectId,
      issuer: `https://securetoken.googleapis.com/${projectId}`,
    });
  } catch (err) {
    throw new ApiError(401, `Firebase authentication failed: ${err.message}`);
  }

  if (!verified?.sub || String(verified.sub).length > 128) {
    throw new ApiError(401, 'Firebase token is missing a valid user subject.');
  }

  return {
    uid: String(verified.sub),
    email: verified.email ? String(verified.email).trim().toLowerCase() : '',
    emailVerified: Boolean(verified.email_verified),
    name: verified.name ? String(verified.name).trim() : '',
    picture: verified.picture ? String(verified.picture).trim() : '',
  };
};
