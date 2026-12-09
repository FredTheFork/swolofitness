import { connect } from 'node:http2';
import {
  loadApnsCredentials,
  loadFcmServiceAccount,
  type FcmServiceAccount,
} from '@swolo/platform';
import { importPKCS8, SignJWT } from 'jose';

export interface PushMessage {
  readonly token: string;
  readonly platform: 'ios' | 'android';
  readonly title: string;
  readonly body: string;
  readonly data: Record<string, string>;
}

export class PushNotConfiguredError extends Error {
  constructor(provider: string) {
    super(`${provider} push credentials are not configured`);
    this.name = 'PushNotConfiguredError';
  }
}

/** APNs token authentication over the production HTTP/2 endpoint. */
export async function sendApns(message: PushMessage): Promise<void> {
  const config = loadApnsCredentials();
  if (!config) throw new PushNotConfiguredError('APNs');
  const key = await importPKCS8(config.privateKey, 'ES256');
  const jwt = await new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: config.keyId })
    .setIssuer(config.teamId)
    .setIssuedAt()
    .sign(key);
  const client = connect('https://api.push.apple.com:443');
  try {
    await new Promise<void>((resolve, reject) => {
      const request = client.request({
        ':method': 'POST',
        ':path': `/3/device/${message.token}`,
        authorization: `bearer ${jwt}`,
        'apns-topic': config.bundleId,
        'apns-push-type': 'alert',
        'apns-priority': '10',
        'content-type': 'application/json',
      });
      let status = 0;
      let responseBody = '';
      request.on('response', (headers) => {
        status = Number(headers[':status'] ?? 0);
      });
      request.on('data', (chunk: Buffer) => {
        responseBody += chunk.toString();
      });
      request.on('end', () => {
        if (status >= 200 && status < 300) resolve();
        else reject(new Error(`APNs ${String(status)}: ${responseBody.slice(0, 300)}`));
      });
      request.on('error', reject);
      request.end(
        JSON.stringify({
          aps: { alert: { title: message.title, body: message.body }, sound: 'default' },
          ...message.data,
        }),
      );
    });
  } finally {
    client.close();
  }
}

let cachedFcmToken: { token: string; expiresAt: number } | null = null;

async function fcmAccessToken(account: FcmServiceAccount): Promise<string> {
  if (cachedFcmToken && cachedFcmToken.expiresAt > Date.now() + 60_000) {
    return cachedFcmToken.token;
  }
  const key = await importPKCS8(account.private_key, 'RS256');
  const assertion = await new SignJWT({
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
  })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(account.client_email)
    .setAudience(account.token_uri ?? 'https://oauth2.googleapis.com/token')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(key);
  const response = await fetch(account.token_uri ?? 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!response.ok) throw new Error(`FCM token exchange failed: ${String(response.status)}`);
  const body = (await response.json()) as { access_token: string; expires_in: number };
  cachedFcmToken = {
    token: body.access_token,
    expiresAt: Date.now() + body.expires_in * 1000,
  };
  return body.access_token;
}

/** FCM HTTP v1 with a service-account bearer token. */
export async function sendFcm(message: PushMessage): Promise<void> {
  const account = loadFcmServiceAccount();
  if (!account) throw new PushNotConfiguredError('FCM');
  const token = await fcmAccessToken(account);
  const response = await fetch(
    `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.project_id)}/messages:send`,
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          token: message.token,
          notification: { title: message.title, body: message.body },
          data: message.data,
          android: {
            priority: 'high',
            notification: {
              // The app maps this action to the authenticated in-app screen.
              click_action: 'com.swolo.app.OPEN_NOTIFICATION',
            },
          },
          apns: { payload: { aps: { sound: 'default' } } },
        },
      }),
    },
  );
  if (!response.ok) {
    throw new Error(`FCM ${String(response.status)}: ${(await response.text()).slice(0, 300)}`);
  }
}
