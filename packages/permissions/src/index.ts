export const PERMISSIONS = {
  // Platform level (college role ma kahile pani dinna)
  COLLEGES_MANAGE: 'colleges.manage',

  // College settings, members, roles
  COLLEGE_VIEW: 'college.view',
  COLLEGE_UPDATE: 'college.update',
  MEMBERS_VIEW: 'members.view',
  MEMBERS_INVITE: 'members.invite',
  MEMBERS_UPDATE: 'members.update',
  MEMBERS_REMOVE: 'members.remove',
  ROLES_VIEW: 'roles.view',
  ROLES_MANAGE: 'roles.manage',

  // Academics, people
  ACADEMICS_VIEW: 'academics.view',
  ACADEMICS_MANAGE: 'academics.manage',
  STUDENTS_VIEW: 'students.view',
  STUDENTS_CREATE: 'students.create',
  STUDENTS_UPDATE: 'students.update',
  STUDENTS_ARCHIVE: 'students.archive',
  STUDENTS_PERSONAL_VIEW: 'students.personal.view',
  ENROLLMENTS_VIEW: 'enrollments.view',
  ENROLLMENTS_MANAGE: 'enrollments.manage',
  TEACHERS_VIEW: 'teachers.view',
  TEACHERS_CREATE: 'teachers.create',
  TEACHERS_UPDATE: 'teachers.update',

  // Attendance
  ATTENDANCE_VIEW: 'attendance.view',
  ATTENDANCE_CREATE: 'attendance.create',
  ATTENDANCE_UPDATE: 'attendance.update',
  ATTENDANCE_APPROVE: 'attendance.approve',

  // Examinations
  EXAMINATIONS_VIEW: 'examinations.view',
  EXAMINATIONS_CREATE: 'examinations.create',
  EXAMINATIONS_MARKS_ENTER: 'examinations.marks.enter',
  EXAMINATIONS_MARKS_VERIFY: 'examinations.marks.verify',
  EXAMINATIONS_RESULTS_PUBLISH: 'examinations.results.publish',

  // Finance
  FINANCE_VIEW: 'finance.view',
  FINANCE_INVOICE_CREATE: 'finance.invoice.create',
  FINANCE_PAYMENT_COLLECT: 'finance.payment.collect',
  FINANCE_REFUND_APPROVE: 'finance.refund.approve',
  FINANCE_REPORTS_VIEW: 'finance.reports.view',

  REPORTS_VIEW: 'reports.view',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/** College ko role ma dina milne sabai permission (platform ko permission bahek). */
export const COLLEGE_PERMISSIONS: Permission[] = Object.values(PERMISSIONS).filter(
  (p) => p !== PERMISSIONS.COLLEGES_MANAGE,
);

export interface RolePreset {
  key: string;
  name: string;
  description: string;
  permissions: readonly Permission[];
}

const P = PERMISSIONS;

export const ROLE_PRESETS: readonly RolePreset[] = [
  {
    key: 'college_owner',
    name: 'College Owner',
    description: 'Full access to the college workspace.',
    permissions: COLLEGE_PERMISSIONS,
  },
  {
    key: 'college_admin',
    name: 'College Admin',
    description: 'Daily administration. Cannot manage roles or approve refunds.',
    permissions: COLLEGE_PERMISSIONS.filter(
      (p) => p !== P.ROLES_MANAGE && p !== P.FINANCE_REFUND_APPROVE,
    ),
  },
  {
    key: 'teacher',
    name: 'Teacher',
    description: 'Attendance and marks entry for assigned classes.',
    permissions: [
      P.COLLEGE_VIEW,
      P.ACADEMICS_VIEW,
      P.STUDENTS_VIEW,
      P.ATTENDANCE_VIEW,
      P.ATTENDANCE_CREATE,
      P.ATTENDANCE_UPDATE,
      P.EXAMINATIONS_VIEW,
      P.EXAMINATIONS_MARKS_ENTER,
    ],
  },
  {
    key: 'accountant',
    name: 'Accountant',
    description: 'Fees, invoices and payments. No access to examination results.',
    permissions: [
      P.COLLEGE_VIEW,
      P.STUDENTS_VIEW,
      P.FINANCE_VIEW,
      P.FINANCE_INVOICE_CREATE,
      P.FINANCE_PAYMENT_COLLECT,
      P.FINANCE_REPORTS_VIEW,
    ],
  },
  {
    key: 'exam_controller',
    name: 'Exam Controller',
    description: 'Examinations, marks verification and result publication.',
    permissions: [
      P.COLLEGE_VIEW,
      P.ACADEMICS_VIEW,
      P.STUDENTS_VIEW,
      P.EXAMINATIONS_VIEW,
      P.EXAMINATIONS_CREATE,
      P.EXAMINATIONS_MARKS_ENTER,
      P.EXAMINATIONS_MARKS_VERIFY,
      P.EXAMINATIONS_RESULTS_PUBLISH,
      P.REPORTS_VIEW,
    ],
  },
];