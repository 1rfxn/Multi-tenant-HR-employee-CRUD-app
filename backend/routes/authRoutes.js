import express from 'express';
import jwt from 'jsonwebtoken';
import HRUser from '../models/HRUser.js';
import { verifyToken } from '../middleware/authMiddleware.js';

const router = express.Router();

/**
 * Generates a signed JWT containing the HR tenant's hrId and companyName.
 * @param {import('mongoose').Document} hrUser
 * @returns {string}
 */
const signAuthToken = (hrUser) => {
  return jwt.sign(
    {
      hrId: hrUser._id.toString(),
      companyName: hrUser.companyName,
    },
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    }
  );
};

/**
 * Shapes the safe public HR user object returned to the client.
 * @param {import('mongoose').Document} hrUser
 */
const formatUserResponse = (hrUser) => ({
  hrId: hrUser._id,
  name: hrUser.name,
  email: hrUser.email,
  companyName: hrUser.companyName,
  createdAt: hrUser.createdAt,
});

/**
 * Escapes special regex characters for safe case-insensitive exact lookups.
 * @param {string} str
 */
const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * @route   POST /api/auth/register
 * @desc    Register a new HR user and create an isolated company tenant
 * @access  Public
 */
router.post('/register', async (req, res, next) => {
  try {
    const { name, email, password, companyName } = req.body;

    if (!name?.trim() || !email?.trim() || !password || !companyName?.trim()) {
      return res.status(400).json({
        message: 'Name, email, password, and companyName are all required.',
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        message: 'Password must be at least 6 characters long.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const trimmedCompany = companyName.trim();

    const existingEmail = await HRUser.findOne({ email: normalizedEmail });
    if (existingEmail) {
      return res.status(409).json({
        message: 'An HR account with this email already exists.',
      });
    }

    // Prevent duplicate companies differing only by casing (e.g., "Acme Corp" vs "acme corp")
    const existingCompany = await HRUser.findOne({
      companyName: { $regex: new RegExp(`^${escapeRegex(trimmedCompany)}$`, 'i') },
    });
    if (existingCompany) {
      return res.status(409).json({
        message: 'This company name is already registered. Each company must be unique.',
      });
    }

    const hrUser = await HRUser.create({
      name: name.trim(),
      email: normalizedEmail,
      password,
      companyName: trimmedCompany,
    });

    const token = signAuthToken(hrUser);

    return res.status(201).json({
      message: 'HR account registered successfully.',
      token,
      user: formatUserResponse(hrUser),
    });
  } catch (error) {
    if (error.code === 11000) {
      const duplicateField = Object.keys(error.keyPattern || {})[0];
      const message =
        duplicateField === 'companyName'
          ? 'This company name is already registered.'
          : 'An HR account with this email already exists.';
      return res.status(409).json({ message });
    }

    if (error.name === 'ValidationError') {
      const firstMessage = Object.values(error.errors)[0]?.message || 'Invalid input data.';
      return res.status(400).json({ message: firstMessage });
    }

    return next(error);
  }
});

/**
 * @route   POST /api/auth/login
 * @desc    Authenticate an HR user and return a tenant-scoped JWT
 * @access  Public
 */
router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email?.trim() || !password) {
      return res.status(400).json({
        message: 'Email and password are required.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Explicitly include password because HRUser schema sets select: false
    const hrUser = await HRUser.findOne({ email: normalizedEmail }).select('+password');

    if (!hrUser) {
      return res.status(401).json({
        message: 'Invalid email or password.',
      });
    }

    const isMatch = await hrUser.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({
        message: 'Invalid email or password.',
      });
    }

    const token = signAuthToken(hrUser);

    return res.status(200).json({
      message: 'Login successful.',
      token,
      user: formatUserResponse(hrUser),
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   GET /api/auth/me
 * @desc    Return currently authenticated HR user profile
 * @access  Private
 */
router.get('/me', verifyToken, async (req, res, next) => {
  try {
    const hrUser = await HRUser.findById(req.user.hrId);

    if (!hrUser) {
      return res.status(404).json({ message: 'HR user account not found.' });
    }

    return res.status(200).json({ user: formatUserResponse(hrUser) });
  } catch (error) {
    return next(error);
  }
});

export default router;
