import 'reflect-metadata';
import {
  loadConfig,
  Database,
  randomToken,
  readStaffBootstrapPassword,
} from '@swolo/platform';
import { hashPassword } from '../auth/password.js';

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main(): Promise<void> {
  const email = argument('email')?.trim().toLowerCase();
  const name = argument('name')?.trim();
  const role = argument('role') ?? 'admin';
  if (!email || !name) {
    throw new Error(
      'Usage: staff:create --email <email> --name <display name> [--role moderator|admin|support]',
    );
  }
  if (!['moderator', 'admin', 'support'].includes(role)) {
    throw new Error('Role must be moderator, admin or support');
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new Error('A valid email address is required');
  }

  const supplied = readStaffBootstrapPassword();
  const password = supplied ?? randomToken(24);
  if (password.length < 12) {
    throw new Error('STAFF_PASSWORD must be at least 12 characters');
  }

  const config = loadConfig();
  const database = new Database({
    connectionString: config.databaseUrl,
    applicationName: 'swolo-staff-bootstrap',
    maxConnections: 1,
  });
  try {
    const existing = await database.query('SELECT 1 FROM staff_user WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      throw new Error('A staff account already uses that email address');
    }
    const passwordHash = await hashPassword(password);
    await database.query(
      `INSERT INTO staff_user (email, display_name, password_hash, role, mfa_enabled)
       VALUES ($1, $2, $3, $4, false)`,
      [email, name, passwordHash, role],
    );
    process.stdout.write(
      `Created staff account ${email} (${role}).\n` +
        (supplied
          ? 'Password read from STAFF_PASSWORD; it was not printed.\n'
          : `One-time password: ${password}\nStore it now and change it after first sign-in.\n`),
    );
  } finally {
    await database.close();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    `Staff bootstrap failed: ${error instanceof Error ? error.message : 'unknown error'}\n`,
  );
  process.exitCode = 1;
});
