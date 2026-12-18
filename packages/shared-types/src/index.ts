export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'BUSINESS_RULE_VIOLATION'
  | 'TENANT_SUSPENDED'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR';

export interface ApiSuccess<T = unknown, M = Record<string, unknown>> {
  success: true;
  message: string;
  data: T;
  meta?: M;
}

export interface ApiError {
  success: false;
  message: string;
  errorCode: ErrorCode;
  details?: unknown;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}