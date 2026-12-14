import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

/**
 * Verifies the Bearer JWT from the Authorization header and attaches
 * the authenticated tenant identity (hrId, companyName) onto req.user.
 */
export const verifyToken = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      message: 'Authentication required. Please provide a valid Bearer token.',
    });
  }

  const token = authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({
      message: 'Authentication token is missing.',
    });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    if (!decoded.hrId || !mongoose.Types.ObjectId.isValid(decoded.hrId)) {
      return res.status(401).json({
        message: 'Invalid token payload.',
      });
    }

    req.user = {
      hrId: decoded.hrId,
      companyName: decoded.companyName,
    };

    return next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        message: 'Session expired. Please log in again.',
      });
    }

    return res.status(401).json({
      message: 'Invalid authentication token.',
    });
  }
};
