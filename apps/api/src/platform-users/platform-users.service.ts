import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { PlatformRole, PlatformUser, PlatformUserDocument } from './schemas/platform-user.schema';

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

@Injectable()
export class PlatformUsersService {
  constructor(@InjectModel(PlatformUser.name) private readonly model: Model<PlatformUser>) {}

  count(): Promise<number> {
    return this.model.countDocuments().exec();
  }

  findByEmailWithPassword(email: string): Promise<PlatformUserDocument | null> {
    return this.model.findOne({ email }).select('+passwordHash').exec();
  }

  findById(id: string): Promise<PlatformUserDocument | null> {
    return this.model.findById(id).exec();
  }

  findByIdWithMfa(id: string): Promise<PlatformUserDocument | null> {
    return this.model.findById(id).select('+mfaSecretEnc').exec();
  }

  create(data: {
    fullName: string;
    email: string;
    passwordHash: string;
    role: PlatformRole;
  }): Promise<PlatformUserDocument> {
    return this.model.create(data);
  }

  async savePendingMfaSecret(id: string, secretEnc: string): Promise<void> {
    await this.model.updateOne({ _id: id, mfaEnabled: false }, { $set: { mfaSecretEnc: secretEnc } });
  }

  async enableMfa(id: string, step: number): Promise<void> {
    await this.model.updateOne(
      { _id: id },
      {
        $set: { mfaEnabled: true, mfaLastStep: step, lastLoginAt: new Date(), failedLoginCount: 0 },
        $unset: { lockedUntil: 1 },
      },
    );
  }

  async recordMfaSuccess(id: string, step: number): Promise<void> {
    await this.model.updateOne(
      { _id: id },
      {
        $set: { mfaLastStep: step, lastLoginAt: new Date(), failedLoginCount: 0 },
        $unset: { lockedUntil: 1 },
      },
    );
  }

  async recordLoginFailure(id: string): Promise<void> {
    const user = await this.model
      .findByIdAndUpdate(id, { $inc: { failedLoginCount: 1 } }, { returnDocument: 'after' })
      .exec();
    if (user && user.failedLoginCount >= MAX_FAILED) {
      await this.model.updateOne(
        { _id: id },
        { $set: { lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000), failedLoginCount: 0 } },
      );
    }
  }
}