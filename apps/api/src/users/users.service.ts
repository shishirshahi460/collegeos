import { ConflictException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User, UserDocument } from './schemas/user.schema';

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;

@Injectable()
export class UsersService {
  constructor(@InjectModel(User.name) private readonly model: Model<User>) {}

  findByEmail(email: string): Promise<UserDocument | null> {
    return this.model.findOne({ email }).exec();
  }

  findByEmailWithPassword(email: string): Promise<UserDocument | null> {
    return this.model.findOne({ email }).select('+passwordHash').exec();
  }

  findById(id: string): Promise<UserDocument | null> {
    return this.model.findById(id).exec();
  }

  findManyByIds(ids: string[]): Promise<UserDocument[]> {
    return this.model.find({ _id: { $in: ids } }).exec();
  }

  async create(data: { fullName: string; email: string; passwordHash: string }): Promise<UserDocument> {
    try {
      return await this.model.create(data);
    } catch (err) {
      if ((err as { code?: number }).code === 11000) {
        throw new ConflictException('An account with this email already exists');
      }
      throw err;
    }
  }

  async setPassword(id: string, passwordHash: string): Promise<void> {
    await this.model.updateOne(
      { _id: id },
      { $set: { passwordHash, failedLoginCount: 0 }, $unset: { lockedUntil: 1 } },
    );
  }

  async recordLoginSuccess(id: string): Promise<void> {
    await this.model.updateOne(
      { _id: id },
      { $set: { lastLoginAt: new Date(), failedLoginCount: 0 }, $unset: { lockedUntil: 1 } },
    );
  }

  async recordLoginFailure(id: string): Promise<void> {
    const user = await this.model
      .findByIdAndUpdate(id, { $inc: { failedLoginCount: 1 } }, { returnDocument: 'after' })
      .exec();
    if (user && user.failedLoginCount >= MAX_FAILED_LOGINS) {
      await this.model.updateOne(
        { _id: id },
        { $set: { lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000), failedLoginCount: 0 } },
      );
    }
  }
}