import User from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { validateEmail, validatePassword } from '../utils/validators.js';
import { signAuthToken, getCookieOptions } from '../middleware/authMiddleware.js';
import { verifyFirebaseIdToken } from '../services/firebaseAuthService.js';

const sanitizeUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  avatar: user.avatar,
  preferredLanguage: user.preferredLanguage,
  isBlocked: Boolean(user.isBlocked),
  blockedReason: user.blockedReason || '',
  assistantSettings: user.assistantSettings,
  aiUsage: user.aiUsage,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

const assertUserNotBlocked = (user) => {
  if (!user?.isBlocked) return;
  const reason = user.blockedReason ? ` (${user.blockedReason})` : '';
  throw new ApiError(
    403,
    `Your account has been blocked by an administrator${reason}.`,
    { code: 'ACCOUNT_BLOCKED' }
  );
};

export const register = asyncHandler(async (req, res) => {
  const { name, email, password, preferredLanguage } = req.body;

  if (!name || String(name).trim().length < 2) {
    throw new ApiError(400, 'Name must be at least 2 characters.');
  }
  if (!validateEmail(email)) {
    throw new ApiError(400, 'Please provide a valid email address.');
  }
  const pwCheck = validatePassword(password);
  if (!pwCheck.valid) {
    throw new ApiError(400, pwCheck.message);
  }

  const normalizedEmail = email.trim().toLowerCase();
  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    throw new ApiError(409, 'An account with this email already exists.');
  }

  const user = await User.create({
    name: String(name).trim(),
    email: normalizedEmail,
    password,
    preferredLanguage: preferredLanguage ? String(preferredLanguage).trim() : 'English',
  });

  const token = signAuthToken(user._id);
  res.cookie('jarvis_token', token, getCookieOptions());

  res.status(201).json({
    success: true,
    user: sanitizeUser(user),
    token,
  });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  if (!validateEmail(email) || !password) {
    throw new ApiError(400, 'Valid email and password are required.');
  }

  const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+password');
  if (!user) {
    throw new ApiError(401, 'Invalid email or password.');
  }

  assertUserNotBlocked(user);

  if (user.authProvider === 'firebase' && !user.password) {
    throw new ApiError(
      401,
      'This account uses Google/Firebase Sign-In. Click "Continue with Google" or use "Forgot password?".'
    );
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    throw new ApiError(401, 'Invalid email or password.');
  }

  const token = signAuthToken(user._id);
  res.cookie('jarvis_token', token, getCookieOptions());

  res.json({
    success: true,
    user: sanitizeUser(user),
    token,
  });
});

export const logout = asyncHandler(async (_req, res) => {
  res.clearCookie('jarvis_token', {
    ...getCookieOptions(),
    maxAge: 0,
  });

  res.json({
    success: true,
    message: 'Logged out successfully.',
  });
});

export const getMe = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    user: sanitizeUser(req.user),
  });
});

export const firebaseLogin = asyncHandler(async (req, res) => {
  const { idToken, name: requestedName, preferredLanguage } = req.body || {};
  const fbUser = await verifyFirebaseIdToken(idToken);

  if (!fbUser.email) {
    throw new ApiError(400, 'Firebase account must have an email address.');
  }

  let user = await User.findOne({
    $or: [{ firebaseUid: fbUser.uid }, { email: fbUser.email }],
  });

  if (user) {
    assertUserNotBlocked(user);
    let changed = false;
    if (!user.firebaseUid) {
      user.firebaseUid = fbUser.uid;
      changed = true;
    }
    if (!user.avatar && fbUser.picture) {
      user.avatar = fbUser.picture.slice(0, 500);
      changed = true;
    }
    if (changed) {
      await user.save();
    }
  } else {
    const rawName = requestedName || fbUser.name || fbUser.email.split('@')[0];
    const safeName = String(rawName).trim().slice(0, 80);
    user = await User.create({
      name: safeName.length >= 2 ? safeName : `${safeName} User`,
      email: fbUser.email,
      authProvider: 'firebase',
      firebaseUid: fbUser.uid,
      avatar: fbUser.picture ? fbUser.picture.slice(0, 500) : '',
      preferredLanguage: preferredLanguage
        ? String(preferredLanguage).trim()
        : 'Bangla & English',
    });
  }

  const token = signAuthToken(user._id);
  res.cookie('jarvis_token', token, getCookieOptions());

  res.json({
    success: true,
    user: sanitizeUser(user),
    token,
  });
});
