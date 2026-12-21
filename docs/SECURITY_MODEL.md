# Security and publication model

## Roles

- `super_admin`: governance and emergency withdrawal.
- `researcher`: intended to collect evidence and submit draft assessments (submission policies/UI still to be added).
- `food_reviewer`: packaged food and food ingredient assessments.
- `medical_reviewer`: medicine, cosmetic and personal-care assessment review.
- `location_reviewer`: branch and preparation verification.
- `translator`: translation workflow (not a safety approver).
- `community_moderator`: community moderation (not a safety approver).

Role assignments are stored server-side in `user_role_assignments`. Authenticated clients cannot insert, update or delete role assignments.

## Publication

`publish_assessment()` is the intended atomic publication entry point. It checks authentication, reviewer role, submitter/approver separation, submitted state, evidence linkage for non-`unverified` verdicts, and domain-specific reviewer role. It then unpublishes the previous current assessment for the same target, approves and publishes the new assessment, records history/review/audit entries, and appends an offline sync event in one transaction.

Direct client approval/publication is blocked by a trigger. Drafts and unpublished assessments are not exposed by public read policies.

## Evidence

Evidence documents and private storage paths are not public. Published assessment evidence links and limited source metadata may be visible. Never place private contact details, private-group content, or confidential documents in the sync payload.

## Client keys

Only the Supabase anon key may be used in Android/web clients. The service-role key is server-side only. RLS is not a substitute for a backend security review.

## Important remaining work

The current SQL baseline intentionally has no general researcher insert/update policies. Add a narrow draft-submission API or server functions, test with real Auth users, and avoid broad table grants. Review all table grants and storage bucket policies before release.
