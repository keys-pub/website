# Keys.pub Protocol 2 whitepaper update

## User requests

Ok lets review the new v2 spec from scratch. Are there any security issues or things we could simplify further without losing functionality? Use  ML-DSA-65 instead of 44?

Ok lets fix all of these issues and make the simplifications you recommended. Keep ML-DSA-44 for MLS for now. Update the v2 spec and whitepaper.

## Delegated PR verification

Monitor the Keys.pub Protocol 2 recovery PR on branch docs/protocol-2-recovery in keys-pub/website. Use gh pr view docs/protocol-2-recovery --repo keys-pub/website --json number,headRefOid,statusCheckRollup and follow all checks, including queued jobs, to completion. Confirm if none are configured. Fix only in-scope failures in /tmp/keys-protocol2-followup.qPWczpkF/web, preserve tests, commit and push any fixes to this branch, then monitor its new head. Do not merge, deploy or change settings. Report the verified commit, PR number and results. This delegated prompt is already logged.
