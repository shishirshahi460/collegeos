import type { Request } from 'express';

export interface AuthContext {
  userId: string;
  sessionId: string;
}

export interface AuthedRequest extends Request {
  auth?: AuthContext;
}