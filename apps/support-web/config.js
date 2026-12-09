/*
 * Public deployment configuration for the support pages.
 *
 * Replace every placeholder before publishing. `apiBaseUrl` must be the
 * production HTTPS origin with no trailing slash. Never put a secret in this
 * file: it is served to the public browser. The operator name and jurisdiction
 * are displayed on the privacy page and must match the published app-store
 * listing and legal review.
 */
window.SWOLO_CONFIG = {
  apiBaseUrl: "https://api.swolo.invalid",
  supportEmail: "support@swolo.invalid",
  privacyEmail: "privacy@swolo.invalid",
  securityEmail: "security@swolo.invalid",
  operatorName: "[OPERATOR LEGAL NAME]",
  jurisdiction: "[JURISDICTION]"
};
