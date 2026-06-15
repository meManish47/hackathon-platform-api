import { Express } from 'express';

declare global {
  namespace Express {
    export interface Request {
      id?: string;
      user?: {
        id: string;
        email: string;
        role: string;
      };
    }
  }
}
