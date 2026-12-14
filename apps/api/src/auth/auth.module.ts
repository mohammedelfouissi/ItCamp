import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthGuard } from './guards/auth.guard';
import { CsrfGuard } from './guards/csrf.guard';
import { PermissionsGuard } from './guards/permissions.guard';
import { IdentityService } from './identity.service';
import { MfaService } from './mfa.service';
import { SessionService } from './session.service';
import { SessionsController } from './sessions.controller';

@Module({
  controllers: [AuthController, SessionsController],
  providers: [
    AuthService,
    SessionService,
    IdentityService,
    MfaService,
    // Ordre d'exécution : authentification (deny by default), CSRF, puis permissions.
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
  exports: [SessionService, MfaService],
})
export class AuthModule {}
