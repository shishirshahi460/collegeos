import { SetMetadata } from '@nestjs/common';
import type { Permission } from '@collegeos/permissions';

export const REQUIRE_PERMISSIONS_KEY = 'requirePermissions';
/** Sabai listed permission chahincha. Yesle route lai pani tenant-scoped banaucha. */
export const RequirePermissions = (...permissions: Permission[]) =>
  SetMetadata(REQUIRE_PERMISSIONS_KEY, permissions);