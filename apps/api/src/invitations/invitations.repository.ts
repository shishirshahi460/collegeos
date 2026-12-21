import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { TenantRepository } from '../common/tenancy/tenant.repository';
import { Invitation } from './schemas/invitation.schema';

@Injectable()
export class InvitationsRepository extends TenantRepository<Invitation> {
  constructor(@InjectModel(Invitation.name) model: Model<Invitation>) {
    super(model);
  }
}