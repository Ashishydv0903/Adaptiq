import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { User, hashRefreshToken } from '../models/User.js';
import { AppError } from '../middleware/errorHandler.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

/**
 * Helper to generate tokens and store hashed refresh token with rotation family
 */
const createAndSendTokens = async (user, statusCode, res, message = 'Success') => {
  const familyId = crypto.randomUUID();
  const accessToken = user.generateAccessToken();
  const refreshToken = user.generateRefreshToken(familyId);

  // Store SHA-256 hash of refresh token (never store raw refresh token in DB)
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days
  user.refreshTokens.push({
    tokenHash: hashRefreshToken(refreshToken),
    familyId,
    expiresAt
  });
  if (user.refreshTokens.length > 10) {
    user.refreshTokens = user.refreshTokens.slice(-10);
  }
  await user.save({ validateBeforeSave: false });

  // Clean user object
  const userResponse = {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    profile: user.profile,
    demographicGroup: user.demographicGroup
  };

  res.status(statusCode).json({
    success: true,
    message,
    data: {
      user: userResponse,
      accessToken,
      refreshToken
    }
  });
};

/**
 * @desc    Register a new user
 * @route   POST /api/auth/register
 * @access  Public
 */
export const register = async (req, res, next) => {
  try {
    const { name, email, password, demographicGroup, role } = req.body;

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return next(new AppError('An account with this email already exists', 409));
    }

    // Allow candidate (student) or recruiter; admin is restricted to internal/seeded users
    const assignedRole = role === 'recruiter' ? 'recruiter' : 'candidate';

    const user = await User.create({
      name,
      email,
      password,
      role: assignedRole,
      demographicGroup: demographicGroup || 'unspecified'
    });

    await createAndSendTokens(user, 201, res, 'User registered successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Login user
 * @route   POST /api/auth/login
 * @access  Public
 */
export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email }).select('+password');
    if (!user) {
      return next(new AppError('Invalid email or password', 401));
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return next(new AppError('Invalid email or password', 401));
    }

    await createAndSendTokens(user, 200, res, 'Login successful');
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Refresh access token
 * @route   POST /api/auth/refresh
 * @access  Public
 */
export const refreshToken = async (req, res, next) => {
  try {
    const { refreshToken: incomingToken } = req.body;

    // Verify refresh token signature
    let decoded;
    try {
      decoded = jwt.verify(incomingToken, env.JWT_REFRESH_SECRET);
    } catch (err) {
      return next(new AppError('Invalid or expired refresh token. Please log in again.', 401));
    }

    const user = await User.findById(decoded.id);
    if (!user) {
      return next(new AppError('User not found', 401));
    }

    const incomingHash = hashRefreshToken(incomingToken);

    // Check for reuse / theft of an already-rotated refresh token
    const wasRevoked = Array.isArray(user.revokedRefreshTokenHashes) &&
      user.revokedRefreshTokenHashes.some((r) => r.tokenHash === incomingHash);

    if (wasRevoked) {
      logger.warn('Refresh token reuse detected; revoking all active sessions', {
        userId: String(user._id)
      });
      await User.findByIdAndUpdate(user._id, {
        $set: { refreshTokens: [] }
      }).catch(() => {});
      return next(new AppError('Refresh token reuse detected. All sessions revoked. Please log in again.', 401));
    }

    // Match by SHA-256 hash (or legacy plain token)
    const tokenEntry = user.refreshTokens.find(
      (t) =>
        (t.tokenHash && t.tokenHash === incomingHash) ||
        (t.token && t.token === incomingToken)
    );
    if (!tokenEntry) {
      return next(new AppError('Refresh token revoked or invalid', 401));
    }
    if (tokenEntry.expiresAt && new Date(tokenEntry.expiresAt) < new Date()) {
      return next(new AppError('Refresh token expired. Please log in again.', 401));
    }

    // Rotate refresh token: invalidate old hash cleanly and issue new token pair in same family
    const familyId = tokenEntry.familyId || decoded.familyId || crypto.randomUUID();
    const newAccessToken = user.generateAccessToken();
    const newRefreshToken = user.generateRefreshToken(familyId);
    const newHash = hashRefreshToken(newRefreshToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await User.findByIdAndUpdate(user._id, {
      $pull: { refreshTokens: { _id: tokenEntry._id } },
      $push: {
        revokedRefreshTokenHashes: {
          $each: [{ tokenHash: incomingHash, revokedAt: new Date() }],
          $slice: -25
        }
      }
    }).then(() =>
      User.findByIdAndUpdate(user._id, {
        $push: {
          refreshTokens: { tokenHash: newHash, familyId, expiresAt }
        }
      })
    ).catch(async () => {
      user.refreshTokens = user.refreshTokens.filter((t) => t._id !== tokenEntry._id);
      user.refreshTokens.push({ tokenHash: newHash, familyId, expiresAt });
      user.revokedRefreshTokenHashes = user.revokedRefreshTokenHashes || [];
      user.revokedRefreshTokenHashes.push({ tokenHash: incomingHash, revokedAt: new Date() });
      await user.save({ validateBeforeSave: false }).catch(() => {});
    });

    res.status(200).json({
      success: true,
      message: 'Token refreshed successfully',
      data: {
        accessToken: newAccessToken,
        refreshToken: newRefreshToken
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Logout user (revoke refresh token)
 * @route   POST /api/auth/logout
 * @access  Private
 */
export const logout = async (req, res, next) => {
  try {
    const { refreshToken: incomingToken } = req.body || {};
    if (incomingToken && req.user) {
      const incomingHash = hashRefreshToken(incomingToken);
      await User.findByIdAndUpdate(req.user._id || req.user.id, {
        $pull: {
          refreshTokens: { $or: [{ tokenHash: incomingHash }, { token: incomingToken }] }
        },
        $push: {
          revokedRefreshTokenHashes: {
            $each: [{ tokenHash: incomingHash, revokedAt: new Date() }],
            $slice: -25
          }
        }
      }).catch(() => {});
    }

    res.status(200).json({
      success: true,
      message: 'Logged out successfully'
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get currently logged in user profile
 * @route   GET /api/auth/me
 * @access  Private
 */
export const getMe = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id);
    res.status(200).json({
      success: true,
      data: {
        user
      }
    });
  } catch (error) {
    next(error);
  }
};
