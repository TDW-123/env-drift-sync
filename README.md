# env-drift-sync

[![CI](https://github.com/TDW-123/env-drift-sync/actions/workflows/ci.yml/badge.svg)](https://github.com/TDW-123/env-drift-sync/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](package.json)

**Zero-dependency CLI comparing `.env`, Docker Compose, GitHub Actions, and Kubernetes manifests via SHA-256 fingerprints — zero plaintext secrets ever printed.**

## Why This Exists

Production outages happen when a team adds a variable to `.env` but forgets `docker-compose.yml` or Kubernetes manifests. Comparing files manually risks leaking secrets into terminals or CI logs. `env-drift-sync` compares only SHA-256 value hashes.

## Benchmark

Measured on Node.js (`npm run bench`):

| Workload | Total Time | Throughput |
| --- | ---: | --- |
| 100 keys SHA-256 diff × 1,000 runs | 554.21 ms | **1,804 diffs/sec** |

## Quick Start

```bash
npx env-drift-sync .env docker-compose.yml .github/workflows/ci.yml
npx env-drift-sync .env deployment.yaml --json
npx env-drift-sync .env terraform.tfvars --json
```

Terraform variable files ending in `.tfvars` or `.tfvars.json` are recognized
automatically. Native files support top-level literal strings, numbers,
booleans, null, heredocs and balanced lists/maps. Nested map keys are not
reported as environment variables. Collections are compared using their source
spelling (JSON collections use compact JSON), not semantic HCL evaluation.
This is a bounded extractor, not a complete HCL validator or interpreter.
Unsupported top-level expressions and malformed input detected by the extractor
fail with a generic message containing no values.

## Contributing

Add a new config source adapter in 2 minutes — see [CONTRIBUTING.md](CONTRIBUTING.md).

## 15 Good First Issues

1. ~~Add `terraform-tfvars` source adapter~~
2. Add `helm-values` source adapter
3. Add `vercel-json` env source adapter
4. Add `fly-toml` env source adapter
5. Add `railway-json` env source adapter
6. Add `gitlab-ci` `.gitlab-ci.yml` source adapter
7. Add `render-yaml` source adapter
8. Add `dockerfile-env` parser (`ENV` / `ARG` lines)
9. Add `--salt` option for HMAC-SHA256 keyed fingerprints
10. Add `--ignore-keys` regex filter for intentional per-env overrides
11. Add `--keys-only` mode ignoring value hashes
12. Add Markdown table report output for PR summaries
13. Add GitHub Actions annotation output mode
14. Add multi-document Kubernetes YAML (`---`) support
15. Add interactive `.env.example` sync helper

## License

[MIT](LICENSE) © TDW-123
