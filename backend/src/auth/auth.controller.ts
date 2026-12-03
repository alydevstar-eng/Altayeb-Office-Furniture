import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from './auth.guard';
import { type AuthEmployee, AuthService } from './auth.service';

@Controller('api/auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  login(
    @Body() body: { username: string; password: string },
  ): Promise<{ accessToken: string; employee: AuthEmployee }> {
    return this.authService.login(body.username, body.password);
  }

  @UseGuards(AuthGuard)
  @Get('me')
  me(
    @Req() req: { user: { sub: number } },
  ): Promise<AuthEmployee> {
    return this.authService.getProfile(req.user.sub);
  }

  @UseGuards(AuthGuard)
  @Get('me/evaluations')
  myEvaluations(@Req() req: { user: { sub: number } }) {
    return this.authService.getMyEvaluations(req.user.sub);
  }
}
