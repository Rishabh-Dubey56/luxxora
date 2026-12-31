import { Global, Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { CookieService } from './cookies.js';
import { GoogleService } from './google.service.js';
import { GuestService } from './guest.service.js';
import { SessionService } from './session.service.js';

@Global()
@Module({
  controllers: [AuthController],
  providers: [AuthService, SessionService, CookieService, GuestService, GoogleService],
  exports: [AuthService, SessionService, CookieService, GuestService, GoogleService],
})
export class AuthModule {}
