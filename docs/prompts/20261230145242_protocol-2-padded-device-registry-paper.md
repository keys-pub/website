# Keys.pub Protocol 2 whitepaper and browser checks

## User requests

Could we register devices on sigchain (and get benefits of that) but leave the amount of devices and names and details hidden?

Ok lets do it. Use the padded device registry on the public sigchain and keep device counts and details hidden. Update the v2 spec, whitepaper and tests.

## Delegated PR verification

Monitor the Keys.pub Protocol 2 whitepaper and browser checks pull request on branch docs/padded-device-registry in keys-pub/website. Use gh pr view docs/padded-device-registry --repo keys-pub/website --json number,headRefOid,statusCheckRollup and check all checks including queued work through completion on that exact head. Confirm if none are configured. For a hosted runner capacity cancellation retry only the affected job. Fix only in-scope failures in /private/tmp/keys-registry.ZrmRfaGG/web, keep coverage, commit and push fixes to that branch, then monitor again. Do not merge, publish deployments or change settings. Report the PR number, verified SHA and results. This delegated prompt is already logged.
