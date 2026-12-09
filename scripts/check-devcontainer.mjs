#!/usr/bin/env node
// Keeps the GitHub Codespaces dev container and its origin helpers valid.
// Runs without Docker: it checks the configuration and the shell helpers only.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(join(root, path), 'utf8');

const fail = (message) => {
  console.error(`check-devcontainer: ${message}`);
  process.exit(1);
};

let config;
try {
  config = JSON.parse(read('.devcontainer/devcontainer.json'));
} catch (error) {
  fail(`.devcontainer/devcontainer.json is not valid JSON: ${error.message}`);
}

const nodeVersion = read('.node-version').trim();
const features = config.features ?? {};
const nodeFeature = features['ghcr.io/devcontainers/features/node:2'];
if (!nodeFeature || String(nodeFeature.version) !== nodeVersion) {
  fail(`the node feature must install Node ${nodeVersion} from .node-version`);
}
if (!('ghcr.io/devcontainers/features/docker-in-docker:4' in features)) {
  fail('docker-in-docker is required to run the local stack');
}

const forwarded = [...(config.forwardPorts ?? [])].sort((a, b) => a - b);
const expectedForwarded = [3000, 3001, 8025];
if (JSON.stringify(forwarded) !== JSON.stringify(expectedForwarded)) {
  fail(`forwardPorts must be exactly ${expectedForwarded.join(', ')}`);
}

const attributes = config.portsAttributes ?? {};
for (const port of [3002, 5432, 6379, 1025]) {
  if (attributes[String(port)]?.onAutoForward !== 'ignore') {
    fail(`port ${port} must set onAutoForward to ignore`);
  }
}
if (config.otherPortsAttributes?.onAutoForward !== 'ignore') {
  fail('otherPortsAttributes.onAutoForward must be ignore');
}

const command = config.postCreateCommand ?? '';
if (!command.includes('.devcontainer/post-create.sh')) {
  fail('postCreateCommand must run .devcontainer/post-create.sh');
}
for (const path of ['.devcontainer/post-create.sh', 'scripts/dev-codespace']) {
  if (!existsSync(join(root, path))) {
    fail(`${path} is missing`);
  }
}
const devCodespaceMode = statSync(join(root, 'scripts/dev-codespace')).mode;
if ((devCodespaceMode & 0o111) === 0) {
  fail('scripts/dev-codespace is not executable');
}

const harness = `
set -euo pipefail
source scripts/lib/common.sh
is_codespace
[[ "$(codespace_url 3000)" == "https://swolo-ci-3000.app.github.dev" ]]
[[ "$(codespace_ws_url 3001)" == "wss://swolo-ci-3001.app.github.dev" ]]
tmp="$(mktemp)"
printf 'APP_ORIGIN=http://localhost:3000\\nREALTIME_URL=ws://localhost:3001\\n' >"$tmp"
sync_codespace_env 3000 3001 "$tmp"
grep -Fx 'APP_ORIGIN=https://swolo-ci-3000.app.github.dev' "$tmp" >/dev/null
grep -Fx 'REALTIME_URL=wss://swolo-ci-3001.app.github.dev' "$tmp" >/dev/null
if sync_codespace_env 3000 3001 "$tmp"; then
  echo 'second sync changed an already-correct env file' >&2
  exit 1
fi
rm -f "$tmp"
`;

try {
  execFileSync('bash', ['-c', harness], {
    cwd: root,
    env: {
      ...process.env,
      CODESPACE_NAME: 'swolo-ci',
      GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: 'app.github.dev',
    },
    stdio: 'pipe',
  });
} catch (error) {
  if (error.stderr) {
    console.error(String(error.stderr));
  }
  fail('the Codespaces origin helpers failed');
}

console.log('check-devcontainer: configuration and Codespaces origin helpers are valid');
