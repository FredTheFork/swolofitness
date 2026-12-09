# SWOLO support site

Static supporting pages for the native SWOLO iOS and Android applications. This is **not** a consumer web application and contains no app functionality: it publishes the privacy policy, community guidelines, support contacts and the external account-deletion resource required for app-store compliance.

## Files

| File | Purpose |
|---|---|
| `index.html` | Landing page and links to the supporting pages |
| `privacy.html` | Privacy policy, data-subject rights, operator and jurisdiction |
| `support.html` | Support, privacy and security contact details |
| `community-guidelines.html` | Community rules, safety guidance and enforcement |
| `delete-account.html` | External account-deletion request form and deletion scope |
| `config.js` | Public deployment values; contains placeholders only |
| `support.js` | Applies configured contact/legal values and submits the deletion form |
| `styles.css` | Plain functional styling, light and dark colour schemes |

## Preview locally

From this directory:

```sh
python3 -m http.server 4173
```

Then open <http://localhost:4173/>. The deletion form deliberately refuses to submit while `apiBaseUrl` contains `.invalid`, so a local preview cannot create a real privacy request by accident.

## Replace before publishing

Edit `config.js` and replace every placeholder:

- `apiBaseUrl` — production HTTPS API origin, with no trailing slash (for example, `https://api.example.com`). The form appends `/v1/privacy/requests/public`.
- `supportEmail` — monitored general support address.
- `privacyEmail` — monitored privacy/data-request address.
- `securityEmail` — monitored security-report address.
- `operatorName` — exact legal entity or data-controller name used in the app-store listing and legal review.
- `jurisdiction` — legal jurisdiction of the operator.

The operator name and jurisdiction are rendered on `privacy.html`. Do not publish while any `[PLACEHOLDER]`, `.invalid` host or unmonitored address remains. Also review the policy date and content with legal counsel; this repository does not constitute legal advice.

## Deployment requirements

- Serve the directory from a static HTTPS host at a **stable public URL**. Proposed paths are `/`, `/privacy.html`, `/support.html`, `/delete-account.html` and `/community-guidelines.html` under one origin (or an equivalent stable privacy/support subdomain layout).
- The Google Play **external account-deletion URL** must point directly to the published `delete-account.html` and must be reachable without signing in.
- The privacy policy URL used in App Store Connect and Google Play Console must be the published `privacy.html`.
- The support email and privacy policy URL must be live **before** store submission.
- The deletion form posts JSON to the public privacy-request endpoint:

  `POST {apiBaseUrl}/v1/privacy/requests/public`
  with `kind: "erasure"`, `body` and `contact_email`.

  The API must be deployed, reachable from the public origin, and configured to verify the request and process deletion server-side. The static page does not delete an account by itself. Preserve the existing rate limit and verification flow.
- Allow the support site origin to call the API (CORS) if the API enforces an allowlist for browser requests. Verify this on the deployed origin.
- Keep `config.js` public: it must never contain credentials, API keys, signing secrets or private tokens.

## Pre-submission checklist

- [ ] `apiBaseUrl` points to the production HTTPS API and the public privacy endpoint accepts the documented request.
- [ ] `supportEmail`, `privacyEmail` and `securityEmail` are monitored, working addresses.
- [ ] Operator/legal name and jurisdiction are complete and match the store listing.
- [ ] Privacy policy and support pages are live at stable HTTPS URLs.
- [ ] Support email and privacy policy URL are verified live before App Store and Google Play submission.
- [ ] Google Play external account-deletion URL points to the published deletion page.
- [ ] In-app account deletion is present and verified separately on both native applications.
- [ ] Deletion requests are verified and processed server-side; retention exceptions match the published policy.
- [ ] CORS and TLS work on the deployed origin.
- [ ] Reviewer credentials and instructions are supplied through App Store Connect and Google Play Console review notes.

## Verification status

Only static checks have been run for this directory: JavaScript syntax and local relative-link/accessibility checks. The site has **not** been deployed or exercised in a browser here; the live form and CORS behaviour require a deployed API and must be verified on the published origin.
