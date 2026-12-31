import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { addressSchema, preferencesSchema, profileSchema, type AddressInput, type PreferencesInput, type ProfileInput } from '@luxora/validation';
import { AuthService } from '../auth/auth.service.js';
import { Auth, type AuthContext } from '../common/http.js';
import { UsersService } from './users.service.js';

/** A signed-in person's own account. There is no user id in any path, so nobody can address someone else. */
@ApiTags('Account')
@Controller('account')
export class UsersController {
  constructor(private readonly users: UsersService, private readonly auth: AuthService) {}

  @Patch('profile')
  async profile(@Auth() auth: AuthContext, @Body({ schema: profileSchema }) body: ProfileInput) {
    await this.users.updateProfile(auth.userId, body);
    return this.auth.me(auth.userId);
  }

  @Patch('preferences')
  async preferences(@Auth() auth: AuthContext, @Body({ schema: preferencesSchema }) body: PreferencesInput) {
    await this.users.updatePreferences(auth.userId, body);
    return this.auth.me(auth.userId);
  }

  @Get('addresses')
  addresses(@Auth() auth: AuthContext) {
    return this.users.addresses(auth.userId);
  }

  @Post('addresses')
  addAddress(@Auth() auth: AuthContext, @Body({ schema: addressSchema }) body: AddressInput) {
    return this.users.addAddress(auth.userId, body);
  }

  @Patch('addresses/:id')
  updateAddress(@Auth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body({ schema: addressSchema }) body: AddressInput) {
    return this.users.updateAddress(auth.userId, id, body);
  }

  @HttpCode(200)
  @Delete('addresses/:id')
  async removeAddress(@Auth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.users.removeAddress(auth.userId, id);
    return { ok: true };
  }

  @Get('sessions')
  sessions(@Auth() auth: AuthContext) {
    return this.users.listSessions(auth);
  }

  @HttpCode(200)
  @Delete('sessions/:id')
  async endSession(@Auth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.users.endSession(auth, id);
    return { ok: true };
  }
}
