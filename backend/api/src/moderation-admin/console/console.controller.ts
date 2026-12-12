import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { AppConfig } from '@swolo/platform';
import { AppError, Errors } from '../../common/app-error.js';
import { RateLimit } from '../../common/http/decorators.js';
import { requestOrigin } from '../../common/http/origin.js';
import { ProfessionalService } from '../../professional/professional.service.js';
import { StaffAuthService } from '../../staff/staff-auth.service.js';
import type { StaffPrincipal, StaffRole } from '../../staff/principal.js';
import { VenuesService } from '../../venues/venues.service.js';
import { APP_CONFIG } from '../../tokens.js';
import { ModerationAdminService } from '../moderation-admin.service.js';
import { CASE_STATES, DECISIONS, REPORT_STATUSES } from '../moderation-admin.dto.js';
import {
  clearConsoleCookieHeader,
  CONSOLE_SESSION_SECONDS,
  consoleCookieHeader,
  consoleCsrfToken,
  readCookie,
  sameOriginPost,
  signConsoleSession,
  verifyConsoleCsrf,
  verifyConsoleSession,
  CONSOLE_COOKIE,
} from './console-auth.js';
import {
  appealsPage,
  casePage,
  casesPage,
  claimsPage,
  errorPage,
  loginPage,
  page,
  qualificationsPage,
  reportPage,
  reportsPage,
} from './console-view.js';

const CSP =
  "default-src 'none'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

const CSS = `
:root { color-scheme: dark; }
* { box-sizing: border-box; }
body { margin: 0; background: #0c0d10; color: #e8e9ee; font: 15px/1.45 system-ui, sans-serif; }
header { display: flex; gap: 18px; align-items: center; padding: 14px 22px; background: #15171c; border-bottom: 1px solid #262a33; flex-wrap: wrap; }
header strong { letter-spacing: .08em; font-size: 13px; text-transform: uppercase; }
nav { display: flex; gap: 14px; align-items: center; flex-wrap: wrap; }
nav a, nav button.link { color: #b9c0cf; text-decoration: none; font-size: 14px; }
nav a:hover { color: #fff; }
nav .who { margin-left: auto; color: #7d8494; font-size: 13px; }
main { max-width: 1080px; margin: 0 auto; padding: 26px 22px 60px; }
h1 { font-size: 24px; margin: 0 0 18px; }
h2 { font-size: 18px; margin: 24px 0 10px; }
h3 { font-size: 15px; margin: 0 0 10px; }
a { color: #9fc4ff; }
table { width: 100%; border-collapse: collapse; background: #14161b; border: 1px solid #262a33; }
th, td { text-align: left; padding: 9px 11px; border-bottom: 1px solid #21252d; vertical-align: top; }
th { font-size: 12px; text-transform: uppercase; letter-spacing: .07em; color: #8b93a4; }
.card { background: #14161b; border: 1px solid #262a33; border-radius: 10px; padding: 16px; margin: 12px 0; }
.card.narrow { max-width: 420px; }
label { display: block; margin: 0 0 12px; font-size: 13px; color: #a9b1c0; }
input, select, textarea, button { font: inherit; }
input, select, textarea { width: 100%; margin-top: 5px; padding: 9px 10px; border-radius: 8px; border: 1px solid #333948; background: #0c0d10; color: #e8e9ee; }
textarea { resize: vertical; }
button { padding: 9px 16px; border: 0; border-radius: 8px; background: #6d8dff; color: #080a10; font-weight: 600; cursor: pointer; }
button.danger { background: #ff7b7b; }
button.link { background: none; color: #b9c0cf; padding: 0; }
form.inline { display: inline-flex; gap: 6px; align-items: center; margin: 0; }
form.inline input, form.inline select { width: auto; margin: 0; padding: 5px 7px; }
form.filters { display: flex; gap: 12px; align-items: end; margin-bottom: 14px; flex-wrap: wrap; }
form.filters label { margin: 0; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 12px; }
dl { display: grid; grid-template-columns: 160px 1fr; gap: 4px 14px; margin: 0; }
dt { color: #8b93a4; font-size: 13px; }
dd { margin: 0; overflow-wrap: anywhere; }
pre { background: #0c0d10; border: 1px solid #262a33; padding: 12px; overflow: auto; max-height: 460px; font-size: 12px; }
ul { padding-left: 20px; }
.error { background: #3a1518; border: 1px solid #7c2c33; padding: 10px 12px; border-radius: 8px; }
.muted { color: #7d8494; font-size: 13px; }
small { color: #7d8494; }
footer { padding: 18px 22px; color: #5e6573; font-size: 12px; border-top: 1px solid #1f232b; }
code { font-size: 12px; }
`;

interface ConsoleSession {
  readonly principal: StaffPrincipal;
  readonly sessionId: string;
}

function stringField(body: Record<string, unknown>, name: string, max: number, min = 1): string {
  const value = body[name];
  if (typeof value !== 'string') {
    throw Errors.validation([{ field: name, code: 'required', message: `${name} is required` }]);
  }
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw Errors.validation([
      { field: name, code: 'invalid_value', message: `${name} has an invalid length` },
    ]);
  }
  return trimmed;
}

function optionalField(body: Record<string, unknown>, name: string, max: number): string | undefined {
  const value = body[name];
  if (typeof value !== 'string' || value.trim() === '') return undefined;
  return value.trim().slice(0, max);
}

function oneOf<T extends string>(
  body: Record<string, unknown>,
  name: string,
  allowed: readonly T[],
): T {
  const value = body[name];
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    throw Errors.validation([
      { field: name, code: 'invalid_value', message: `${name} is not an accepted value` },
    ]);
  }
  return value as T;
}

/**
 * Server-rendered moderation console. It is mounted only on the staff/admin
 * listener (buildAdminModule), never on the member API listener. Every page
 * requires a live staff_session; every POST also requires a same-origin fetch
 * metadata header and a CSRF token bound to that session. No client JavaScript
 * is served, so the whole surface works with scripts disabled.
 */
@Controller('console')
export class StaffConsoleController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(StaffAuthService) private readonly auth: StaffAuthService,
    @Inject(ModerationAdminService) private readonly moderation: ModerationAdminService,
    @Inject(ProfessionalService) private readonly professional: ProfessionalService,
    @Inject(VenuesService) private readonly venues: VenuesService,
  ) {}

  private origin(request: Request): string {
    return requestOrigin(request, this.config);
  }

  private async session(request: Request): Promise<ConsoleSession | null> {
    const raw = readCookie(request.headers.cookie, CONSOLE_COOKIE);
    const sessionId = verifyConsoleSession(this.config.staffJwtSigningKey, raw);
    if (!sessionId) return null;
    try {
      return { principal: await this.auth.validateSession(sessionId), sessionId };
    } catch {
      return null;
    }
  }

  private headers(response: Response): void {
    response.setHeader('content-security-policy', CSP);
    response.setHeader('cache-control', 'no-store');
    response.setHeader('x-frame-options', 'DENY');
    response.setHeader('referrer-policy', 'no-referrer');
    response.type('html');
  }

  private send(response: Response, html: string, status = 200): void {
    this.headers(response);
    response.status(status).send(html);
  }

  private redirect(response: Response, location: string): void {
    response.redirect(303, location);
  }

  private guardPost(request: Request): void {
    if (!sameOriginPost(request.header('sec-fetch-site'))) {
      throw Errors.forbidden('Cross-site form submission refused');
    }
  }

  /** Rejects a malformed id before it reaches a uuid cast in SQL. */
  private id(value: string): string {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
    ) {
      throw Errors.notFound();
    }
    return value;
  }

  private csrf(session: ConsoleSession): string {
    return consoleCsrfToken(this.config.staffJwtSigningKey, session.sessionId);
  }

  private assertCsrf(session: ConsoleSession, body: Record<string, unknown>): void {
    const token = typeof body._csrf === 'string' ? body._csrf : '';
    if (!verifyConsoleCsrf(this.config.staffJwtSigningKey, session.sessionId, token)) {
      throw Errors.forbidden('The form token is missing or expired; reload the page');
    }
  }

  private requireRole(session: ConsoleSession, roles: readonly StaffRole[]): void {
    if (!roles.includes(session.principal.role)) {
      throw Errors.forbidden('Your staff role cannot perform this action');
    }
  }

  private fail(
    response: Response,
    error: unknown,
    principal: StaffPrincipal | null,
  ): void {
    if (error instanceof AppError) {
      this.send(response, errorPage(error.statusCode, error.clientDetail, principal), error.statusCode);
      return;
    }
    this.send(response, errorPage(500, 'The console could not complete that action.', principal), 500);
  }

  @Get('assets/console.css')
  css(@Res() response: Response): void {
    response.setHeader('content-type', 'text/css; charset=utf-8');
    response.setHeader('cache-control', 'public, max-age=3600');
    response.status(200).send(CSS);
  }

  @Get()
  root(@Res() response: Response): void {
    this.redirect(response, '/console/reports');
  }

  @Get('login')
  async loginForm(@Req() request: Request, @Res() response: Response): Promise<void> {
    if (await this.session(request)) {
      this.redirect(response, '/console/reports');
      return;
    }
    this.send(response, loginPage());
  }

  @Post('login')
  @RateLimit({ limit: 10, windowSeconds: 900 })
  async login(
    @Req() request: Request,
    @Body() body: Record<string, unknown>,
    @Res() response: Response,
  ): Promise<void> {
    try {
      this.guardPost(request);
      const email = stringField(body, 'email', 254, 3);
      const password = stringField(body, 'password', 200, 12);
      const mfaCode = optionalField(body, 'mfa_code', 24);
      const result = await this.auth.login(
        { email, password, ...(mfaCode ? { mfa_code: mfaCode } : {}) },
        request,
      );
      const expires = Math.floor(Date.now() / 1000) + CONSOLE_SESSION_SECONDS;
      response.setHeader(
        'set-cookie',
        consoleCookieHeader(
          signConsoleSession(this.config.staffJwtSigningKey, result.session_id, expires),
          CONSOLE_SESSION_SECONDS,
          this.config.isProduction,
        ),
      );
      this.redirect(response, '/console/reports');
    } catch (error) {
      const message =
        error instanceof AppError ? error.clientDetail : 'Sign-in failed; try again.';
      this.send(response, loginPage(message), error instanceof AppError ? error.statusCode : 500);
    }
  }

  @Post('logout')
  async logout(
    @Req() request: Request,
    @Body() body: Record<string, unknown>,
    @Res() response: Response,
  ): Promise<void> {
    const session = await this.session(request);
    if (session) {
      try {
        this.assertCsrf(session, body);
        await this.auth.logout(session.principal);
      } catch {
        // The cookie is cleared regardless; the session expires on its own.
      }
    }
    response.setHeader('set-cookie', clearConsoleCookieHeader(this.config.isProduction));
    this.redirect(response, '/console/login');
  }

  @Get('reports')
  async reports(
    @Req() request: Request,
    @Query() query: Record<string, string | undefined>,
    @Res() response: Response,
  ): Promise<void> {
    const session = await this.session(request);
    if (!session) {
      this.redirect(response, '/console/login');
      return;
    }
    try {
      const status =
        typeof query.status === 'string' &&
        (REPORT_STATUSES as readonly string[]).includes(query.status)
          ? query.status
          : undefined;
      const targetType =
        typeof query.target_type === 'string' && query.target_type.trim() !== ''
          ? query.target_type.trim().slice(0, 40)
          : undefined;
      const result = await this.moderation.listReports({
        ...(status ? { status: status as (typeof REPORT_STATUSES)[number] } : {}),
        ...(targetType ? { target_type: targetType } : {}),
        limit: 50,
      });
      this.send(
        response,
        page(
          'Report queue',
          session.principal,
          reportsPage(result.data as unknown as Readonly<Record<string, unknown>>[], {
            ...(status ? { status } : {}),
            ...(targetType ? { target_type: targetType } : {}),
          }),
          this.csrf(session),
        ),
      );
    } catch (error) {
      this.fail(response, error, session.principal);
    }
  }

  @Get('reports/:reportId')
  async report(
    @Req() request: Request,
    @Param('reportId') reportId: string,
    @Res() response: Response,
  ): Promise<void> {
    const session = await this.session(request);
    if (!session) {
      this.redirect(response, '/console/login');
      return;
    }
    try {
      const report = await this.moderation.reportDetail(this.id(reportId));
      const canDecide = session.principal.role !== 'support';
      const html = page(
        `Report ${report.id.slice(0, 8)}`,
        session.principal,
        reportPage(report as unknown as Readonly<Record<string, unknown>>, this.csrf(session), canDecide),
        this.csrf(session),
      );
      this.send(response, html);
    } catch (error) {
      this.fail(response, error, session.principal);
    }
  }

  @Post('reports/:reportId/triage')
  async triage(
    @Req() request: Request,
    @Param('reportId') reportId: string,
    @Body() body: Record<string, unknown>,
    @Res() response: Response,
  ): Promise<void> {
    const session = await this.session(request);
    if (!session) {
      this.redirect(response, '/console/login');
      return;
    }
    try {
      this.guardPost(request);
      this.assertCsrf(session, body);
      this.requireRole(session, ['moderator', 'admin']);
      const priorityRaw = optionalField(body, 'priority', 2) ?? '2';
      const priority = Number(priorityRaw);
      if (!Number.isInteger(priority) || priority < 1 || priority > 5) {
        throw Errors.validation([
          { field: 'priority', code: 'invalid_value', message: 'priority must be 1 to 5' },
        ]);
      }
      const summary = optionalField(body, 'summary', 2000);
      const result = await this.moderation.triage(session.principal.staffId, this.id(reportId), {
        priority,
        ...(summary ? { summary } : {}),
      });
      this.redirect(response, `/console/cases/${result.id}`);
    } catch (error) {
      this.fail(response, error, session.principal);
    }
  }

  @Get('cases')
  async cases(
    @Req() request: Request,
    @Query() query: Record<string, string | undefined>,
    @Res() response: Response,
  ): Promise<void> {
    const session = await this.session(request);
    if (!session) {
      this.redirect(response, '/console/login');
      return;
    }
    try {
      const state =
        typeof query.state === 'string' && (CASE_STATES as readonly string[]).includes(query.state)
          ? query.state
          : undefined;
      const result = await this.moderation.listCases({
        ...(state ? { state: state as (typeof CASE_STATES)[number] } : {}),
        limit: 50,
      });
      const html = casesPage(
        result.data as unknown as Readonly<Record<string, unknown>>[],
        state,
      );
      this.send(response, page('Cases', session.principal, html, this.csrf(session)));
    } catch (error) {
      this.fail(response, error, session.principal);
    }
  }

  @Get('cases/:caseId')
  async caseDetail(
    @Req() request: Request,
    @Param('caseId') caseId: string,
    @Res() response: Response,
  ): Promise<void> {
    const session = await this.session(request);
    if (!session) {
      this.redirect(response, '/console/login');
      return;
    }
    try {
      const moderationCase = await this.moderation.caseDetail(this.id(caseId));
      this.send(
        response,
        casePage(
          moderationCase as unknown as Readonly<Record<string, unknown>>,
          session.principal,
          this.csrf(session),
        ),
      );
    } catch (error) {
      this.fail(response, error, session.principal);
    }
  }

  @Post('cases/:caseId/assign')
  async assign(
    @Req() request: Request,
    @Param('caseId') caseId: string,
    @Body() body: Record<string, unknown>,
    @Res() response: Response,
  ): Promise<void> {
    const session = await this.session(request);
    if (!session) {
      this.redirect(response, '/console/login');
      return;
    }
    try {
      this.guardPost(request);
      this.assertCsrf(session, body);
      this.requireRole(session, ['moderator', 'admin']);
      await this.moderation.assign(session.principal.staffId, this.id(caseId), {});
      this.redirect(response, `/console/cases/${caseId}`);
    } catch (error) {
      this.fail(response, error, session.principal);
    }
  }

  @Post('cases/:caseId/notes')
  async note(
    @Req() request: Request,
    @Param('caseId') caseId: string,
    @Body() body: Record<string, unknown>,
    @Res() response: Response,
  ): Promise<void> {
    const session = await this.session(request);
    if (!session) {
      this.redirect(response, '/console/login');
      return;
    }
    try {
      this.guardPost(request);
      this.assertCsrf(session, body);
      this.requireRole(session, ['moderator', 'admin']);
      await this.moderation.addNote(session.principal.staffId, this.id(caseId), {
        body: stringField(body, 'body', 4000),
      });
      this.redirect(response, `/console/cases/${caseId}`);
    } catch (error) {
      this.fail(response, error, session.principal);
    }
  }

  @Post('cases/:caseId/decision')
  async decide(
    @Req() request: Request,
    @Param('caseId') caseId: string,
    @Body() body: Record<string, unknown>,
    @Res() response: Response,
  ): Promise<void> {
    const session = await this.session(request);
    if (!session) {
      this.redirect(response, '/console/login');
      return;
    }
    try {
      this.guardPost(request);
      this.assertCsrf(session, body);
      this.requireRole(session, ['moderator', 'admin']);
      const decision = oneOf(body, 'decision', DECISIONS);
      const reason = stringField(body, 'reason', 2000, 3);
      const targetUserId = optionalField(body, 'target_user_id', 36);
      await this.moderation.decide(session.principal.staffId, this.id(caseId), {
        decision,
        reason,
        ...(targetUserId && /^[0-9a-f-]{36}$/i.test(targetUserId)
          ? { target_user_id: targetUserId }
          : {}),
      });
      this.redirect(response, `/console/cases/${caseId}`);
    } catch (error) {
      this.fail(response, error, session.principal);
    }
  }

  @Get('appeals')
  async appeals(@Req() request: Request, @Res() response: Response): Promise<void> {
    const session = await this.session(request);
    if (!session) {
      this.redirect(response, '/console/login');
      return;
    }
    try {
      const result = await this.moderation.listAppeals('open');
      this.send(
        response,
        page(
          'Appeals',
          session.principal,
          appealsPage(
            result.data as unknown as Readonly<Record<string, unknown>>[],
            this.csrf(session),
          ),
          this.csrf(session),
        ),
      );
    } catch (error) {
      this.fail(response, error, session.principal);
    }
  }

  @Post('appeals/:appealId/resolve')
  async resolveAppeal(
    @Req() request: Request,
    @Param('appealId') appealId: string,
    @Body() body: Record<string, unknown>,
    @Res() response: Response,
  ): Promise<void> {
    const session = await this.session(request);
    if (!session) {
      this.redirect(response, '/console/login');
      return;
    }
    try {
      this.guardPost(request);
      this.assertCsrf(session, body);
      this.requireRole(session, ['moderator', 'admin']);
      const state = oneOf(body, 'state', ['granted', 'denied'] as const);
      const note = stringField(body, 'note', 2000, 3);
      await this.moderation.resolveAppeal(
        session.principal.staffId,
        this.id(appealId),
        state,
        note,
      );
      this.redirect(response, '/console/appeals');
    } catch (error) {
      this.fail(response, error, session.principal);
    }
  }

  @Get('qualifications')
  async qualifications(@Req() request: Request, @Res() response: Response): Promise<void> {
    const session = await this.session(request);
    if (!session) {
      this.redirect(response, '/console/login');
      return;
    }
    try {
      const applications = await this.professional.adminApplications(
        { limit: 50 },
        this.origin(request),
      );
      const rows = (applications.data ?? []) as unknown as Readonly<Record<string, unknown>>[];
      this.send(
        response,
        page(
          'Trainer checks',
          session.principal,
          qualificationsPage(rows, this.csrf(session)),
          this.csrf(session),
        ),
      );
    } catch (error) {
      this.fail(response, error, session.principal);
    }
  }

  @Post('qualifications/:qualificationId/decision')
  async qualificationDecision(
    @Req() request: Request,
    @Param('qualificationId') qualificationId: string,
    @Body() body: Record<string, unknown>,
    @Res() response: Response,
  ): Promise<void> {
    const session = await this.session(request);
    if (!session) {
      this.redirect(response, '/console/login');
      return;
    }
    try {
      this.guardPost(request);
      this.assertCsrf(session, body);
      this.requireRole(session, ['moderator', 'admin']);
      const decision = oneOf(body, 'decision', ['verify', 'reject'] as const);
      const reason = optionalField(body, 'reason', 1000);
      await this.professional.adminQualificationDecision(
        session.principal.staffId,
        this.id(qualificationId),
        { decision, ...(reason ? { reason } : {}) },
      );
      this.redirect(response, '/console/qualifications');
    } catch (error) {
      this.fail(response, error, session.principal);
    }
  }

  @Get('venue-claims')
  async venueClaims(@Req() request: Request, @Res() response: Response): Promise<void> {
    const session = await this.session(request);
    if (!session) {
      this.redirect(response, '/console/login');
      return;
    }
    try {
      const claims = await this.venues.listClaims({ status: 'pending' }, this.origin(request));
      const rows = (claims.data ?? []) as unknown as Readonly<Record<string, unknown>>[];
      this.send(
        response,
        page(
          'Venue claims',
          session.principal,
          claimsPage(rows, this.csrf(session)),
          this.csrf(session),
        ),
      );
    } catch (error) {
      this.fail(response, error, session.principal);
    }
  }

  @Post('venue-claims/:claimId/decision')
  async claimDecision(
    @Req() request: Request,
    @Param('claimId') claimId: string,
    @Body() body: Record<string, unknown>,
    @Res() response: Response,
  ): Promise<void> {
    const session = await this.session(request);
    if (!session) {
      this.redirect(response, '/console/login');
      return;
    }
    try {
      this.guardPost(request);
      this.assertCsrf(session, body);
      this.requireRole(session, ['moderator', 'admin']);
      const decision = oneOf(body, 'decision', ['approve', 'reject'] as const);
      const note = optionalField(body, 'note', 1000);
      await this.venues.decideClaim(
        session.principal.staffId,
        this.id(claimId),
        decision,
        note,
      );
      this.redirect(response, '/console/venue-claims');
    } catch (error) {
      this.fail(response, error, session.principal);
    }
  }

}
