import type { Request } from 'express';

export interface RequestMeta {
  ip?: string;
  userAgent?: string;
}

export const metaOf = (req: Request): RequestMeta => ({
  ip: req.ip,
  userAgent: req.headers['user-agent'],
});