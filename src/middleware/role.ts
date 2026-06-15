import { Request, Response, NextFunction } from 'express';
import { errorResponse } from '@/utils/apiResponse';

export const requireRole = (...roles: string[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json(errorResponse('Unauthorized', 'UNAUTHORIZED', 401));
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json(errorResponse('Forbidden: insufficient permissions', 'FORBIDDEN', 403));
    }

    next();
  };
};
