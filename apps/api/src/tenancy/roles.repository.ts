import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { TenantRepository } from '../common/tenancy/tenant.repository';
import { Membership } from './schemas/membership.schema';
import { Role } from './schemas/role.schema';

@Injectable()
export class RolesRepository extends TenantRepository<Role> {
  constructor(@InjectModel(Role.name) model: Model<Role>) {
    super(model);
  }
}

@Injectable()
export class MembershipsRepository extends TenantRepository<Membership> {
  constructor(@InjectModel(Membership.name) model: Model<Membership>) {
    super(model);
  }
}