import { signAwsRequest, type AwsCredentials } from './sigv4.js';

export interface AwsJsonRequest {
  readonly url: string;
  readonly region: string;
  readonly service: string;
  readonly credentials: AwsCredentials;
  readonly body: unknown;
  readonly target?: string;
  readonly contentType?: string;
  readonly method?: string;
  readonly timeoutMs?: number;
}

export interface AwsJsonResponse {
  readonly status: number;
  readonly body: unknown;
  readonly text: string;
}

/**
 * One signed JSON request to an AWS service endpoint. Response bodies are
 * returned, never logged: SES addresses and Secrets Manager values are private.
 */
export async function awsJsonRequest(request: AwsJsonRequest): Promise<AwsJsonResponse> {
  const payload = JSON.stringify(request.body);
  const headers = signAwsRequest({
    method: request.method ?? 'POST',
    url: request.url,
    region: request.region,
    service: request.service,
    credentials: request.credentials,
    headers: {
      'content-type': request.contentType ?? 'application/x-amz-json-1.1',
      ...(request.target ? { 'x-amz-target': request.target } : {}),
    },
    body: payload,
  });
  const response = await fetch(request.url, {
    method: request.method ?? 'POST',
    headers,
    body: payload,
    signal: AbortSignal.timeout(request.timeoutMs ?? 10_000),
  });
  const text = await response.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      body = text;
    }
  }
  return { status: response.status, body, text };
}

export function awsErrorMessage(response: AwsJsonResponse): string {
  const body = response.body;
  if (body && typeof body === 'object') {
    const record = body as Record<string, unknown>;
    for (const key of ['message', 'Message', '__type', 'code']) {
      if (typeof record[key] === 'string') return record[key];
    }
  }
  return `AWS returned ${String(response.status)}`;
}
