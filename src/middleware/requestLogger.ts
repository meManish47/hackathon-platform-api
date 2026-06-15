import morgan from 'morgan';
import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';

// Assign UUID to each request
export const assignRequestId = (req: Request, res: Response, next: NextFunction) => {
  req.id = crypto.randomUUID();
  next();
};

// Morgan format string using custom tokens
morgan.token('id', (req: Request) => req.id);
morgan.token('user', (req: Request) => req.user?.id || 'anonymous');

// Create custom logger
export const requestLogger = morgan(
  '[:date[iso]] :id :user :method :url :status :res[content-length] - :response-time ms'
);
