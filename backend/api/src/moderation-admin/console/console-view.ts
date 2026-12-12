import type { StaffPrincipal } from '../../staff/principal.js';

/**
 * Server-rendered staff console views. Plain HTML, no client framework and no
 * inline script. Every interpolated value is escaped; forms carry the CSRF
 * token the controller checks.
 */

type Row = Readonly<Record<string, unknown>>;

export function escapeHtml(value: unknown): string {
  const raw =
    typeof value === 'string'
      ? value
      : typeof value === 'number' || typeof value === 'boolean'
        ? String(value)
        : value === null || value === undefined
          ? ''
          : (JSON.stringify(value) ?? '');
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function text(value: unknown, fallback = '—'): string {
  if (value === null || value === undefined || value === '') return fallback;
  return escapeHtml(value);
}

function date(value: unknown): string {
  if (typeof value !== 'string' && !(value instanceof Date)) return '—';
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? '—' : escapeHtml(parsed.toISOString().slice(0, 16).replace('T', ' '));
}

function json(value: unknown): string {
  return escapeHtml(JSON.stringify(value, null, 2) ?? '');
}

export function page(
  title: string,
  principal: StaffPrincipal | null,
  body: string,
  csrf = '',
): string {
  const nav = principal
    ? `<nav>
        <a href="/console/reports">Reports</a>
        <a href="/console/cases">Cases</a>
        <a href="/console/appeals">Appeals</a>
        <a href="/console/qualifications">Trainer checks</a>
        <a href="/console/venue-claims">Venue claims</a>
        <span class="who">${text(principal.displayName)} · ${text(principal.role)}</span>
        <form method="post" action="/console/logout" class="inline">
          <input type="hidden" name="_csrf" value="${escapeHtml(csrf)}">
          <button type="submit" class="link">Sign out</button>
        </form>
      </nav>`
    : '';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>${escapeHtml(title)} — SWOLO staff</title>
  <link rel="stylesheet" href="/console/assets/console.css">
</head>
<body>
  <header><strong>SWOLO staff</strong>${nav}</header>
  <main>
    <h1>${escapeHtml(title)}</h1>
    ${body}
  </main>
  <footer>Staff console. Actions are audited.</footer>
</body>
</html>`;
}

export function loginPage(message?: string): string {
  return page(
    'Sign in',
    null,
    `${message ? `<p class="error" role="alert">${escapeHtml(message)}</p>` : ''}
    <form method="post" action="/console/login" class="card narrow">
      <label>Email <input type="email" name="email" autocomplete="username" required maxlength="254"></label>
      <label>Password <input type="password" name="password" autocomplete="current-password" required minlength="12" maxlength="200"></label>
      <label>Authenticator code <input type="text" name="mfa_code" inputmode="numeric" autocomplete="one-time-code" required minlength="6" maxlength="24" placeholder="123456 or recovery code"></label>
      <button type="submit">Sign in</button>
    </form>
    <p class="muted">Staff accounts must enrol an authenticator before production sign-in. Use the API
    <code>POST /v1/admin/auth/mfa/enrol</code> then <code>POST /v1/admin/auth/mfa/activate</code>.</p>`,
  );
}

export function reportsPage(rows: readonly Row[], filters: { status?: string; target_type?: string }): string {
  const options = ['open', 'triaged', 'resolved', 'dismissed']
    .map((status) => `<option value="${status}"${filters.status === status ? ' selected' : ''}>${status}</option>`)
    .join('');
  const body = `<form method="get" action="/console/reports" class="filters">
      <label>Status <select name="status"><option value="">any</option>${options}</select></label>
      <label>Target <input type="text" name="target_type" maxlength="40" value="${text(filters.target_type, '')}"></label>
      <button type="submit">Filter</button>
    </form>
    <table>
      <thead><tr><th>Created</th><th>Target</th><th>Reason</th><th>Reporter</th><th>Status</th><th>Case</th></tr></thead>
      <tbody>
        ${rows
          .map(
            (row) => `<tr>
              <td>${date(row.created_at)}</td>
              <td><a href="/console/reports/${text(row.id)}">${text(row.target_type)}</a><br><small>${text(row.target_id)}</small></td>
              <td>${text(row.reason)}</td>
              <td>${text(row.reporter_username)}</td>
              <td>${text(row.status)}</td>
              <td>${row.case_id ? `<a href="/console/cases/${text(row.case_id)}">open</a>` : '—'}</td>
            </tr>`,
          )
          .join('') || '<tr><td colspan="6">No reports match.</td></tr>'}
      </tbody>
    </table>`;
  return body;
}

export function reportPage(report: Row, csrf: string, canDecide: boolean): string {
  const body = `<section class="card">
      <dl>
        <dt>Target</dt><dd>${text(report.target_type)} · <code>${text(report.target_id)}</code></dd>
        <dt>Reason</dt><dd>${text(report.reason)}</dd>
        <dt>Detail</dt><dd>${text(report.detail)}</dd>
        <dt>Reporter</dt><dd>${text(report.reporter_username)}</dd>
        <dt>Status</dt><dd>${text(report.status)}</dd>
        <dt>Created</dt><dd>${date(report.created_at)}</dd>
      </dl>
      <h2>Target snapshot</h2>
      <pre>${json(report.snapshot)}</pre>
    </section>
    ${
      report.case_id
        ? `<p><a href="/console/cases/${text(report.case_id)}">Open the attached case</a></p>`
        : canDecide
          ? `<form method="post" action="/console/reports/${text(report.id)}/triage" class="card">
              <input type="hidden" name="_csrf" value="${escapeHtml(csrf)}">
              <label>Priority <select name="priority">
                <option value="1">1 — urgent</option><option value="2" selected>2 — normal</option>
                <option value="3">3</option><option value="4">4</option><option value="5">5 — low</option>
              </select></label>
              <label>Summary <textarea name="summary" maxlength="2000" rows="3"></textarea></label>
              <button type="submit">Open a case</button>
            </form>`
          : '<p class="muted">Your role can view reports but not triage them.</p>'
    }`;
  return body;
}

export function casesPage(rows: readonly Row[], state: string | undefined): string {
  const states = ['open', 'investigating', 'awaiting_information', 'resolved', 'closed']
    .map((value) => `<option value="${value}"${state === value ? ' selected' : ''}>${value}</option>`)
    .join('');
  const body = `<form method="get" action="/console/cases" class="filters">
      <label>State <select name="state"><option value="">any</option>${states}</select></label>
      <button type="submit">Filter</button>
    </form>
    <table>
      <thead><tr><th>Priority</th><th>Opened</th><th>Summary</th><th>Reports</th><th>State</th></tr></thead>
      <tbody>
        ${rows
          .map(
            (row) => `<tr>
              <td>${text(row.priority)}</td>
              <td>${date(row.opened_at)}</td>
              <td><a href="/console/cases/${text(row.id)}">${text(row.summary, '(no summary)')}</a></td>
              <td>${text(row.report_count)}</td>
              <td>${text(row.state)}</td>
            </tr>`,
          )
          .join('') || '<tr><td colspan="5">No cases match.</td></tr>'}
      </tbody>
    </table>`;
  return body;
}

export function casePage(
  moderationCase: Row,
  principal: StaffPrincipal,
  csrf: string,
): string {
  const canDecide = principal.role === 'moderator' || principal.role === 'admin';
  const reports = Array.isArray(moderationCase.reports) ? (moderationCase.reports as Row[]) : [];
  const evidence = Array.isArray(moderationCase.evidence) ? (moderationCase.evidence as Row[]) : [];
  const notes = Array.isArray(moderationCase.notes) ? (moderationCase.notes as Row[]) : [];
  const decisions = Array.isArray(moderationCase.decisions) ? (moderationCase.decisions as Row[]) : [];
  const enforcements = Array.isArray(moderationCase.enforcements) ? (moderationCase.enforcements as Row[]) : [];
  const closed = moderationCase.state === 'resolved' || moderationCase.state === 'closed';
  const actionForms = canDecide && !closed
    ? `<div class="grid">
        <form method="post" action="/console/cases/${text(moderationCase.id)}/assign" class="card">
          <h3>Assign to me</h3>
          <input type="hidden" name="_csrf" value="${escapeHtml(csrf)}">
          <button type="submit">Assign</button>
        </form>
        <form method="post" action="/console/cases/${text(moderationCase.id)}/notes" class="card">
          <h3>Add a note</h3>
          <input type="hidden" name="_csrf" value="${escapeHtml(csrf)}">
          <textarea name="body" required minlength="1" maxlength="4000" rows="3"></textarea>
          <button type="submit">Save note</button>
        </form>
        <form method="post" action="/console/cases/${text(moderationCase.id)}/decision" class="card">
          <h3>Decide</h3>
          <input type="hidden" name="_csrf" value="${escapeHtml(csrf)}">
          <input type="hidden" name="target_user_id" value="${text(moderationCase.subject_user_id, '')}">
          <label>Decision <select name="decision">
            <option value="no_action">No action</option>
            <option value="remove_content">Remove content</option>
            <option value="warn">Warn</option>
            <option value="restrict">Restrict</option>
            <option value="suspend">Suspend</option>
            <option value="ban">Ban</option>
            <option value="reinstate">Reinstate</option>
          </select></label>
          <label>Reason <textarea name="reason" required minlength="3" maxlength="2000" rows="3"></textarea></label>
          <button type="submit" class="danger">Apply decision</button>
        </form>
      </div>`
    : '<p class="muted">This case is closed or your role cannot decide.</p>';
  const body = `<p><a href="/console/cases">Back to cases</a></p>
    <section class="card">
      <dl>
        <dt>State</dt><dd>${text(moderationCase.state)}</dd>
        <dt>Priority</dt><dd>${text(moderationCase.priority)}</dd>
        <dt>Assigned</dt><dd>${text(moderationCase.assigned_staff_id)}</dd>
        <dt>Subject</dt><dd>${text(moderationCase.subject_user_id)}</dd>
        <dt>Opened</dt><dd>${date(moderationCase.opened_at)}</dd>
        <dt>Summary</dt><dd>${text(moderationCase.summary)}</dd>
      </dl>
    </section>
    <h2>Reports</h2>
    <table><thead><tr><th>Target</th><th>Reason</th><th>Reporter</th><th>Created</th></tr></thead><tbody>
    ${reports
      .map(
        (row) => `<tr><td>${text(row.target_type)}<br><small>${text(row.target_id)}</small></td>
          <td>${text(row.reason)}</td><td>${text(row.reporter_username)}</td><td>${date(row.created_at)}</td></tr>`,
      )
      .join('') || '<tr><td colspan="4">None</td></tr>'}
    </tbody></table>
    <h2>Evidence snapshots</h2>
    <pre>${json(evidence)}</pre>
    <h2>Notes</h2>
    <ul>${notes.map((note) => `<li>${date(note.created_at)} — ${text(note.body)}</li>`).join('') || '<li>None</li>'}</ul>
    <h2>Decisions</h2>
    <ul>${decisions.map((row) => `<li>${date(row.decided_at)} — ${text(row.decision)}: ${text(row.reason)}</li>`).join('') || '<li>None</li>'}</ul>
    <h2>Enforcements</h2>
    <ul>${enforcements.map((row) => `<li>${text(row.kind)} ${text(row.scope)} until ${date(row.ends_at)} ${row.revoked_at ? '(revoked)' : ''}</li>`).join('') || '<li>None</li>'}</ul>
    ${actionForms}`;
  return page(`Case ${String(moderationCase.id).slice(0, 8)}`, principal, body, csrf);
}

export function appealsPage(rows: readonly Row[], csrf: string): string {
  const body = `<table>
      <thead><tr><th>Created</th><th>Appellant</th><th>Body</th><th>State</th><th>Resolve</th></tr></thead>
      <tbody>
      ${rows
        .map(
          (row) => `<tr>
            <td>${date(row.created_at)}</td>
            <td>${text(row.appellant_id)}</td>
            <td>${text(row.body)}</td>
            <td>${text(row.state)}</td>
            <td>
              <form method="post" action="/console/appeals/${text(row.id)}/resolve" class="inline">
                <input type="hidden" name="_csrf" value="${escapeHtml(csrf)}">
                <select name="state"><option value="granted">grant</option><option value="denied">deny</option></select>
                <input type="text" name="note" required minlength="3" maxlength="2000" placeholder="reason">
                <button type="submit">Apply</button>
              </form>
            </td>
          </tr>`,
        )
        .join('') || '<tr><td colspan="5">No appeals.</td></tr>'}
      </tbody>
    </table>`;
  return body;
}

export function qualificationsPage(applications: readonly Row[], csrf: string): string {
  const body = applications
    .map((application) => {
      const qualifications = Array.isArray(application.qualifications)
        ? (application.qualifications as Row[])
        : [];
      return `<section class="card">
        <h2>${text(application.professional_name)} <small>${text(application.status)}</small></h2>
        <p>${text(application.headline)} — member <code>${text(application.user_id)}</code></p>
        <ul>
          ${qualifications
            .map(
              (qualification) => `<li>${text(qualification.title)} · ${text(qualification.issuer)} · ${text(qualification.status)}
                <form method="post" action="/console/qualifications/${text(qualification.id)}/decision" class="inline">
                  <input type="hidden" name="_csrf" value="${escapeHtml(csrf)}">
                  <select name="decision"><option value="verify">verify</option><option value="reject">reject</option></select>
                  <input type="text" name="reason" maxlength="1000" placeholder="reason">
                  <button type="submit">Save</button>
                </form>
              </li>`,
            )
            .join('') || '<li>No qualifications submitted.</li>'}
        </ul>
      </section>`;
    })
    .join('');
  return body || '<p>No trainer applications.</p>';
}

export function claimsPage(claims: readonly Row[], csrf: string): string {
  const body = `<table>
      <thead><tr><th>Created</th><th>Venue</th><th>Claimant</th><th>Evidence</th><th>Decision</th></tr></thead>
      <tbody>
      ${claims
        .map((claim) => {
          const claimant = (claim.claimant ?? {}) as Row;
          return `<tr>
            <td>${date(claim.created_at)}</td>
            <td>${text(claim.venue_name)}</td>
            <td>${text(claimant.display_name)} <small>@${text(claimant.username)}</small></td>
            <td>${text(claim.evidence)}<br><small>${text(claim.relationship)}</small></td>
            <td>
              <form method="post" action="/console/venue-claims/${text(claim.id)}/decision" class="inline">
                <input type="hidden" name="_csrf" value="${escapeHtml(csrf)}">
                <select name="decision"><option value="approve">approve</option><option value="reject">reject</option></select>
                <input type="text" name="note" maxlength="1000" placeholder="note">
                <button type="submit">Save</button>
              </form>
            </td>
          </tr>`;
        })
        .join('') || '<tr><td colspan="5">No pending claims.</td></tr>'}
      </tbody>
    </table>`;
  return body;
}

export function errorPage(status: number, message: string, principal: StaffPrincipal | null): string {
  return page(
    status === 403 ? 'Not permitted' : 'Something went wrong',
    principal,
    `<p class="error">${escapeHtml(message)}</p><p><a href="/console/reports">Back to the queue</a></p>`,
  );
}

export function notFoundPage(principal: StaffPrincipal | null): string {
  return page('Not found', principal, '<p><a href="/console/reports">Back to the queue</a></p>');
}
