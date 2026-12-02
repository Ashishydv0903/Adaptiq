import mongoose from 'mongoose';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export function hashRefreshToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Please provide a name'],
      trim: true,
      maxlength: [100, 'Name cannot exceed 100 characters']
    },
    email: {
      type: String,
      required: [true, 'Please provide an email address'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [
        /^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,})+$/,
        'Please provide a valid email'
      ]
    },
    password: {
      type: String,
      required: [true, 'Please provide a password'],
      minlength: [6, 'Password must be at least 6 characters'],
      select: false
    },
    role: {
      type: String,
      enum: ['candidate', 'recruiter', 'admin'],
      default: 'candidate'
    },
    isDemo: {
      type: Boolean,
      default: false
    },
    demographicGroup: {
      type: String,
      default: 'unspecified'
    },
    profile: {
      headline: { type: String, default: '' },
      targetRole: { type: String, default: 'Fullstack Engineer' },
      resumeUrl: { type: String, default: '' },
      resumeText: { type: String, default: '' },
      resumeFileName: { type: String, default: '' },
      resumeUpdatedAt: { type: Date, default: null },
      savedJDText: { type: String, default: '' },
      skills: [
        {
          skillId: { type: mongoose.Schema.Types.ObjectId, ref: 'Skill' },
          skillName: { type: String },
          mastery: { type: Number, default: 0.2 },
          lastAssessed: { type: Date, default: Date.now }
        }
      ]
    },
    refreshTokens: [
      {
        token: { type: String },
        tokenHash: { type: String },
        familyId: { type: String },
        expiresAt: { type: Date, required: true },
        createdAt: { type: Date, default: Date.now }
      }
    ],
    revokedRefreshTokenHashes: [
      {
        tokenHash: { type: String, required: true },
        revokedAt: { type: Date, default: Date.now }
      }
    ]
  },
  {
    timestamps: true
  }
);

// Hash password before saving
userSchema.pre('save', async function () {
  if (!this.isModified('password')) {
    return;
  }
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

// Compare password
userSchema.methods.comparePassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

// Generate Access Token (JWT)
userSchema.methods.generateAccessToken = function () {
  return jwt.sign(
    {
      id: this._id,
      email: this.email,
      role: this.role,
      name: this.name
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN }
  );
};

// Generate Refresh Token (JWT with unique jti for safe sub-second rotation)
userSchema.methods.generateRefreshToken = function (familyId = crypto.randomUUID()) {
  return jwt.sign(
    {
      id: this._id,
      type: 'refresh',
      jti: crypto.randomUUID(),
      familyId
    },
    env.JWT_REFRESH_SECRET,
    { expiresIn: env.JWT_REFRESH_EXPIRES_IN }
  );
};

export const User = mongoose.model('User', userSchema);
export default User;
