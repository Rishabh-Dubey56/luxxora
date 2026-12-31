import { Body, Controller, Get, HttpCode, Post, Query, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  changePasswordSchema, forgotPasswordSchema, loginSchema, mfaCodeSchema, mfaLoginSchema, registerSchema, resetPasswordSchema, stepUpSchema, tokenSchema,
} from '@luxora/validation';
import type { z } from 'zod';
import { AuditService } from '../common/audit.service.js';
import { Auth, Public, RateLimit, StepUp, type AuthContext, type Request, type Response } from '../common/http.js';
import { AuthService } from './auth.service.js';
import { CookieService } from './cookies.js';
import { GoogleService } from './google.service.js';
import { SessionService } from './session.service.js';

const OK = { ok: true } as const;

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly google: GoogleService,
    private readonly cookies: CookieService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  @Public()
  @Get('csrf')
  csrf(@Res({ passthrough: true }) res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    return { token: this.cookies.issueCsrf(res) };
  }

  @Public()
  @RateLimit({ name: 'register', limit: 10, windowSeconds: 3600 })
  @Post('register')
  async register(@Body({ schema: registerSchema }) body: z.infer<typeof registerSchema>) {
    await this.auth.register(body);
    return { ok: true, email: body.email };
  }

  @Public()
  @RateLimit({ name: 'login', limit: 40, windowSeconds: 900 })
  @HttpCode(200)
  @Post('login')
  async login(@Body({ schema: loginSchema }) body: z.infer<typeof loginSchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.auth.login(body, req, res);
  }

  @Public()
  @RateLimit({ name: 'login', limit: 40, windowSeconds: 900 })
  @HttpCode(200)
  @Post('login/mfa')
  loginMfa(@Body({ schema: mfaLoginSchema }) body: z.infer<typeof mfaLoginSchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.auth.loginMfa(body.challenge, body.code, req, res);
  }

  @Public()
  @RateLimit({ name: 'refresh', limit: 120, windowSeconds: 900 })
  @HttpCode(200)
  @Post('refresh')
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.refresh(req, res);
    return OK;
  }

  @Public()
  @HttpCode(200)
  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(req, res);
    return OK;
  }

  @HttpCode(200)
  @Post('logout-all')
  async logoutAll(@Auth() auth: AuthContext, @Res({ passthrough: true }) res: Response) {
    const ended = await this.sessions.revokeAll(auth.userId, 'signed out everywhere');
    this.cookies.clearSession(res);
    return { ok: true, ended };
  }

  @Get('me')
  me(@Auth() auth: AuthContext) {
    return this.auth.me(auth.userId);
  }

  @Public()
  @RateLimit({ name: 'verify', limit: 30, windowSeconds: 900 })
  @HttpCode(200)
  @Post('verify-email')
  verify(@Body({ schema: tokenSchema }) body: z.infer<typeof tokenSchema>) {
    return this.auth.verifyEmail(body.token);
  }

  @Public()
  @RateLimit({ name: 'mail-request', limit: 6, windowSeconds: 900 })
  @HttpCode(200)
  @Post('resend-verification')
  async resend(@Body({ schema: forgotPasswordSchema }) body: z.infer<typeof forgotPasswordSchema>) {
    await this.auth.resendVerification(body.email);
    return OK;
  }

  @Public()
  @RateLimit({ name: 'mail-request', limit: 6, windowSeconds: 900 })
  @HttpCode(200)
  @Post('forgot-password')
  async forgot(@Body({ schema: forgotPasswordSchema }) body: z.infer<typeof forgotPasswordSchema>) {
    await this.auth.forgotPassword(body.email);
    return OK;
  }

  @Public()
  @RateLimit({ name: 'reset', limit: 15, windowSeconds: 900 })
  @HttpCode(200)
  @Post('reset-password')
  async reset(@Body({ schema: resetPasswordSchema }) body: z.infer<typeof resetPasswordSchema>) {
    await this.auth.resetPassword(body.token, body.password);
    return OK;
  }

  @HttpCode(200)
  @Post('change-password')
  async change(@Auth() auth: AuthContext, @Body({ schema: changePasswordSchema }) body: z.infer<typeof changePasswordSchema>) {
    await this.auth.changePassword(auth, body.currentPassword, body.password);
    return OK;
  }

  @HttpCode(200)
  @Post('step-up')
  stepUp(@Auth() auth: AuthContext, @Body({ schema: stepUpSchema }) body: z.infer<typeof stepUpSchema>) {
    return this.auth.stepUp(auth, body);
  }

  @StepUp()
  @HttpCode(200)
  @Post('mfa/setup')
  mfaSetup(@Auth() auth: AuthContext) {
    return this.auth.mfaSetup(auth);
  }

  @HttpCode(200)
  @Post('mfa/enable')
  async mfaEnable(@Auth() auth: AuthContext, @Req() req: Request, @Body({ schema: mfaCodeSchema }) body: z.infer<typeof mfaCodeSchema>) {
    const result = await this.auth.mfaEnable(auth, body.code);
    await this.audit.record(req, { action: 'mfa.enable', entityType: 'User', entityId: auth.userId });
    return result;
  }

  @StepUp()
  @HttpCode(200)
  @Post('mfa/disable')
  async mfaDisable(@Auth() auth: AuthContext, @Req() req: Request) {
    await this.auth.mfaDisable(auth);
    await this.audit.record(req, { action: 'mfa.disable', entityType: 'User', entityId: auth.userId });
    return OK;
  }

  @Public()
  @RateLimit({ name: 'google', limit: 30, windowSeconds: 900 })
  @Get('google/start')
  googleStart(@Query('next') next: string | undefined, @Res() res: Response) {
    res.redirect(302, this.google.start(res, next));
  }

  @Public()
  @RateLimit({ name: 'google', limit: 30, windowSeconds: 900 })
  @Get('google/callback')
  async googleCallback(@Req() req: Request, @Res() res: Response, @Query('code') code?: string, @Query('state') state?: string) {
    res.redirect(302, await this.google.finish(req, res, { code, state }));
  }
}
