import { PERMISSIONS } from '@collegeos/permissions';

export interface NavItem {
  href: string;
  label: string;
  permission: string;
  icon: 'dashboard' | 'members' | 'departments' | 'programs' | 'sessions';
}

// Naya page banaepachhi yaha thapne; permission nabhako user le dekhdaina.
export const NAV: NavItem[] = [
  { href: '/app', label: 'Dashboard', permission: PERMISSIONS.COLLEGE_VIEW, icon: 'dashboard' },
  { href: '/app/departments', label: 'Departments', permission: PERMISSIONS.ACADEMICS_VIEW, icon: 'departments' },
  { href: '/app/programs', label: 'Programs', permission: PERMISSIONS.ACADEMICS_VIEW, icon: 'programs' },
  { href: '/app/sessions', label: 'Academic sessions', permission: PERMISSIONS.ACADEMICS_VIEW, icon: 'sessions' },
  { href: '/app/members', label: 'Members', permission: PERMISSIONS.MEMBERS_VIEW, icon: 'members' },
];