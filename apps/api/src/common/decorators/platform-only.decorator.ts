import { SetMetadata } from '@nestjs/common';

export const PLATFORM_ONLY_KEY = 'platformOnly';
/** Route platform session (cos_platform_session) le matra khulchha. */
export const PlatformOnly = () => SetMetadata(PLATFORM_ONLY_KEY, true);