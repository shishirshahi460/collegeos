import type { Request } from 'express';

export type ActorType = 'user' | 'platform';

export interface AuthContext {
  actorType: ActorType;
  actorId: string;
  sessionId: string;
}

export interface AuthedRequest extends Request {
  auth?: AuthContext;
}