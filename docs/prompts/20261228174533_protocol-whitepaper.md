# Keys Protocol whitepaper

## User request

Create an in depth report on the protocol, organized into simpler concepts first and then building up to the more complex choices. Explain why alternatives were considered but not used. Make this a browsable whitepaper style UI with sidebar for skipping to sections. Make it extremely simple design. just basically raw html without too much styling, we will add it later. Create the site at keys.pub/v2/ and we  will make that the root when it is ready.

## Delegated PR monitoring

Monitor the Keys Protocol whitepaper PR on keys-pub/website, branch docs/protocol-whitepaper, using gh pr view docs/protocol-whitepaper --repo keys-pub/website --json number,headRefOid,statusCheckRollup. Wait for queued runs and retry any canceled before starting. Fix failures within scope without weakening checks, commit and push fixes, then monitor the updated PR again. Report the final SHA and results, including if there are no checks. Do not merge, deploy or change settings. This prompt is already logged.
