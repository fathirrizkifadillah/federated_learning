import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { ENV } from '../config/env';
import { prisma } from '../config/prisma';

export interface AuthenticatedRequest extends Request {
  userId?: string;
  userEmail?: string;
  userRole?: 'USER' | 'ADMIN';
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'Authentication token required.',
    });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, ENV.JWT_SECRET) as {
      userId: string;
      email: string;
      role?: 'USER' | 'ADMIN';
    };
    req.userId = decoded.userId;
    req.userEmail = decoded.email;
    req.userRole = decoded.role || 'USER';
    next();
  } catch {
    return res.status(401).json({
      error: 'INVALID_TOKEN',
      message: 'Session token expired or signature invalid.',
    });
  }
}

export async function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  if (!req.userId) {
    return res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'Authentication required.',
    });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: { role: true, email: true },
    });
    const isAdmin =
      user?.role === 'ADMIN' ||
      (user?.email && ENV.ADMIN_EMAILS.includes(user.email.toLowerCase()));

    if (!isAdmin) {
      return res.status(403).json({
        error: 'FORBIDDEN',
        message: 'Administrator privileges required.',
      });
    }
    req.userRole = 'ADMIN';
    next();
  } catch (err) {
    next(err);
  }
}
