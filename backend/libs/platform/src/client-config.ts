export const CLIENT_LIMITS = Object.freeze({
  image_max_bytes: 15 * 1024 * 1024,
  video_max_bytes: 150 * 1024 * 1024,
  moment_video_max_seconds: 180,
  post_video_max_seconds: 600,
  page_default_limit: 20,
  page_max_limit: 100,
});

export interface ClientConfig {
  readonly min_supported_version: {
    readonly ios: string;
    readonly android: string;
  };
  readonly capabilities: Record<string, boolean>;
  readonly limits: Record<string, number>;
  readonly realtime_url: string;
  readonly map_style_url: string;
  readonly locales: string[];
}

export function resolveMapStyleUrl(
  mapStyleUrl: string,
  requestOrigin: string,
): string {
  if (mapStyleUrl.startsWith('/')) {
    return new URL(mapStyleUrl, requestOrigin).toString();
  }
  return mapStyleUrl;
}

function isLoopback(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname === '[::1]'
  );
}

function isLocalRequest(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    isLoopback(host) ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.endsWith('.local')
  );
}

/**
 * The generated local REALTIME_URL is loopback so the iOS simulator works out
 * of the box. An Android emulator reaches the host at 10.0.2.2 and a physical
 * device reaches it at a LAN address, so a loopback realtime URL would point the
 * client at itself. Rewrite only the host for a local/LAN request; an explicit
 * tunnel URL is left untouched and must be supplied by configuration.
 */
export function resolveRealtimeUrl(
  realtimeUrl: string,
  requestOrigin: string,
): string {
  const configured = new URL(realtimeUrl);
  const request = new URL(requestOrigin);
  if (!isLoopback(configured.hostname) || !isLocalRequest(request.hostname)) {
    return realtimeUrl;
  }
  configured.hostname = request.hostname;
  if (configured.pathname === '/' && !configured.search && !configured.hash) {
    return `${configured.protocol}//${configured.host}`;
  }
  return configured.toString();
}
