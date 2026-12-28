# Access and moderation

These are release requirements. The initial local Compose instance does not implement all controls. Keep it on loopback.

## Identity

Use [email verification](../EMAIL_REGISTRATION.md) and optional [Google and Apple sign-in](../SOCIAL_LOGIN.md). The administrator controls registration and provider availability. Preserve password recovery and verification mail while activity notifications are deferred. Keep credentials outside version control, images and diagnostic output.

Owners and administrators must enroll in 2FA before accessing the catalog or administrative routes. Save the recovery codes and continue in the same session. Setup revokes other sessions. Other users can enable 2FA in Security. Verify session listing, single and global revocation, rate limits, bot protection, device limits and an administrative audit trail before public access. Restrict administrative routes on the server.

## Initial role policy

| Role | Scope | Upload quota |
| --- | --- | --- |
| Owner | Server ownership and all settings | Unlimited |
| Admin | Accounts, catalog and settings | Unlimited |
| Moderator | Review uploads and correct metadata | 500 GB |
| Contributor | Submit recordings | 50 GB |
| User | Listen and manage personal content | Disabled |

Allow individual overrides. Charge only incremental storage. The planned admin dashboard covers users, concurrent streams, catalog counts, capacity, CPU, RAM, GPU, network, queues, analysis, alerts, activity and aggregated listening trends.

## Later uploads

Accept resumable batches and folders with progress and submission history. Confirm publication rights. Validate authorization, quota, format and integrity before metadata enrichment and duplicate review. Keep submissions separate from the shared scanner until approved. Only the uploader and reviewers can access pending media. Record rejection reasons. Publish approved files and enqueue analysis.

On account deletion, remove private files, preferences and personal listening history. Retain published recordings only with independent storage rights. Keep statistics private by default and require mutual consent for taste comparisons.
