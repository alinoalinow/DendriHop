# Release checklist

## Private evaluation

- [x] Review version, lockfiles, MIT license, dependency register and security guidance.
- [x] Build standalone and MSI with compiler path remapping.
- [x] Run local tests, restart checks, SSH fixtures and test installation.
- [x] Record benchmark limitations and known defects.
- [ ] Verify private GitHub checks for the exact release revision and downloaded asset digests.

## Before public distribution

- [ ] Obtain explicit owner authorization for public visibility and publication.
- [ ] Review third-party obligations, including the ten additional notices collected for this release.
- [ ] Test live GPT streaming with a dedicated credential and approved external MCP endpoints.
- [ ] Verify hardware, upgrades, rollback and clean desktop behavior beyond CI.
- [ ] Review memory usage, sustained throughput, accessibility, input latency and frame rate.
- [x] Remove the transitive chrono dependency and repeat Rust and npm audits.
- [ ] Arrange independent security review and signing. Verify Authenticode after signing, then regenerate checksums.
- [ ] Confirm release assets exclude real profiles, private data, logs and keys.

Keep the release in draft until its intended distribution is approved.
