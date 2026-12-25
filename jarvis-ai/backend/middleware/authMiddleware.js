import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import User from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';

export const protect = asyncHandler(async (req, res, next) => {
  let token = req.cookies?.jarvis_token;

  if (!token && req.headers.authorization?.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    throw new ApiError(401, 'Authentication required. Please log in.');
  }

  if (!env.jwtSecret) {
    throw new ApiError(500, 'Server authentication configuration is incomplete.');
  }

  let decoded;
  try {
    decoded = jwt.verify(token, env.jwtSecret);
  } catch (err) {
    res.clearCookie('jarvis_token', { ...getCookieOptions(), maxAge: 0 });
    throw new ApiError(401, 'Invalid or expired session. Please log in again.');
  }

  const user = await User.findById(decoded.userId).select('-password');
  if (!user) {
    res.clearCookie('jarvis_token', { ...getCookieOptions(), maxAge: 0 });
    throw new ApiError(401, 'User account no longer exists.');
  }

  if (user.isBlocked) {
    res.clearCookie('jarvis_token', { ...getCookieOptions(), maxAge: 0 });
    const reason = user.blockedReason ? ` (${user.blockedReason})` : '';
    throw new ApiError(
      403,
      `Your account has been blocked by an administrator${reason}.`,
      { code: 'ACCOUNT_BLOCKED' }
    );
  }

  req.user = user;
  next();
});

export const signAuthToken = (userId) => {
  if (!env.jwtSecret) {
    throw new ApiError(500, 'JWT_SECRET is not configured on the server.');
  }
  return jwt.sign({ userId }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
};

export const getCookieOptions = () => ({
  httpOnly: true,
  secure: env.nodeEnv === 'production',
  sameSite: env.nodeEnv === 'production' ? 'none' : 'lax',
  maxAge: 7 * 24 * 60 * 60 * 1000,
  path: '/',
});
