import type { Request } from 'express';

export type ActorType = 'user' | 'platform';

export interface AuthContext {
  actorType: ActorType;
  actorId: string;
  sessionId: string;
}

export interface TenantContext {
  collegeId: string;
  slug: string;
  collegeName: string;
  dateDisplay: 'AD' | 'BS' | 'BOTH';
  membershipId: string;
  roles: { id: string; key?: string; name: string }[];
  permissions: string[];
}

export interface AuthedRequest extends Request {
  auth?: AuthContext;
  tenant?: TenantContext;
}