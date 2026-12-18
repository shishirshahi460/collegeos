export const PERMISSIONS = {
  COLLEGES_MANAGE: 'colleges.manage',
  STUDENTS_VIEW: 'students.view',
  STUDENTS_CREATE: 'students.create',
  STUDENTS_UPDATE: 'students.update',
  STUDENTS_ARCHIVE: 'students.archive',
  ATTENDANCE_VIEW: 'attendance.view',
  ATTENDANCE_CREATE: 'attendance.create',
  ATTENDANCE_UPDATE: 'attendance.update',
  FINANCE_VIEW: 'finance.view',
  FINANCE_PAYMENT_COLLECT: 'finance.payment.collect',
  FINANCE_REFUND_APPROVE: 'finance.refund.approve',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];