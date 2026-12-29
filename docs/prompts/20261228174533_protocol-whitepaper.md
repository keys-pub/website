# Keys Protocol whitepaper

## User request

Create an in depth report on the protocol, organized into simpler concepts first and then building up to the more complex choices. Explain why alternatives were considered but not used. Make this a browsable whitepaper style UI with sidebar for skipping to sections. Make it extremely simple design. just basically raw html without too much styling, we will add it later. Create the site at keys.pub/v2/ and we  will make that the root when it is ready.

## Delegated PR monitoring

Monitor the Keys Protocol whitepaper PR on keys-pub/website, branch docs/protocol-whitepaper, using gh pr view docs/protocol-whitepaper --repo keys-pub/website --json number,headRefOid,statusCheckRollup. Wait for queued runs and retry any canceled before starting. Fix failures within scope without weakening checks, commit and push fixes, then monitor the updated PR again. Report the final SHA and results, including if there are no checks. Do not merge, deploy or change settings. This prompt is already logged.

## Follow-up on public account claims and portable keys

Does the new protocol handle publishing and verifying signed claims on sites like github?

Ok lets add support for publishing, verifying and revoking signed claims on GitHub and other sites without requiring centralized infrastructure. Update the spec and whitepaper.

Also the old design used a key id which was actually both the signing and encryption key (via conversion). Can the new protocol adopt the same system with the new key format?

Are you sure there is no way to turn an id into a key like we did in v1? ARE YOU REALLY SURE!?!?!?

Can ids be a fingerprint (signed output from the key)... should we have key rotations force a whole new identity to keep this idea?

## Delegated verification of the claims update

Monitor the public claims and self-contained ID update on keys-pub/website PR #33 on docs/protocol-whitepaper with gh pr view 33 --repo keys-pub/website --json headRefOid,statusCheckRollup. Wait through queued runs, retry any canceled before starting, fix failures within scope without weakening checks, commit and push any fixes and monitor the new head again. Report the final SHA and results including no checks. Do not merge, deploy or change settings. This prompt is already logged.

## Follow-up on rotation and chat continuity

Is that desirable? Should we reconsider?

## Delegated verification of the rotation update

Recheck the trusted-device rotation update on keys-pub/website PR #33, branch docs/protocol-whitepaper, with gh pr view 33 --repo keys-pub/website --json headRefOid,statusCheckRollup. Verify the newest head through all checks, including queued jobs. Retry cancellations before start. Fix failures within scope without weakening checks, commit and push fixes and monitor again. Report the SHA and results including no checks. Do not merge, deploy or change settings. This prompt is already logged.
