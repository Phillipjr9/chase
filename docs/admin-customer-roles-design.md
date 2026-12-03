# Linked administrator and customer identities

Status: customer-to-limited-admin promotion implemented on the working branch; reverse conversion, migration of existing administrators and a unified view chooser remain incomplete. No live accounts have been changed.

## Requested behavior

- Super-admin-created administrators also have customer profiles. They appear in the Customers area and can access both their customer and administrator views.
- The super administrator can grant or remove administrator access for a customer.
- A linked administrator and customer use one password. The current implementation uses separate customer and administrator sign-in pages; a single post-login view chooser is not implemented.
- For existing administrators, the super administrator reviews each account and links an existing customer or creates a new profile; do not automatically merge records.
- Before removing administrator access, the super administrator must choose an active replacement administrator for the affected administrator's customers. Preserve customer accounts, messages, private notes, and history during reassignment. Current deletion is blocked while customers remain assigned; a guided reassignment-and-removal workflow remains to be implemented.

## Requirements before release

- Introduce an explicit stable identity link between a customer profile and administrator account. Do not match or merge existing records automatically by username or email. Plan an audited, reversible migration of existing administrators; handle collisions without overwriting customer data.
- Make the sign-in destination explicit when both roles exist. Existing customer login currently routes recognized administrator usernames to administrator sign-in; simply creating a second profile with the same username would make customer sign-in inaccessible. Define password/reset behavior for both roles and protect the super-admin identity.
- Restrict role changes and reassignment to the super administrator. Validate the replacement is active, eligible, and not the administrator being removed. Move all affected ownership and revoke existing administrator sessions atomically with the role change.

## Delegated Super Administrator access (implemented)

- The environment root can grant a staff account **full Super Administrator access** (`superAdmin: true`), which gives it everything the root can do except the root-only items: granting or changing Super Administrator access, managing any account that holds it, editing the root identity and its default support contact, global root session revocation, and exporting or restoring staff accounts in a backup.
- The root can instead grant **individual Super Administrator powers** (`superPrivileges`): `allCustomers`, `manageStaff`, `promoteCustomers`, `assignOwners`, `overdraft`, `manageSettings`, `backupRestore`, `batchEngines`, `fullAudit`. The account keeps the limited-admin scope for everything that was not delegated.
- **Only the environment root** may grant, change, or remove this access, or edit/link/disable/delete an account that holds it (or the personal customer profile linked to it). A full delegate is refused (`403`, audited) exactly like a staff manager with `manageStaff` — including on their own account — so no admin below the root can create, transfer, or sideline a Super Administrator.
- Read-only auditors can never hold Super Administrator access: grants are rejected, demotion to auditor clears it, and an auditor session never receives privileges.
- Access is re-read from the staff record on every request, and any real change bumps `sessionVersion` and signs that staff member out of the console, so a stale token cannot keep old powers.
- Manage it under **Settings & backup → staff table → Super Admin Access** (full-access switch plus one checkbox per power), or tick *Grant full Super Administrator access* when creating a staff account. See `docs/super-admin-capabilities.md` §0 and `tests/super-admin-delegation.mjs`.
- Preserve all customer data and messages when granting or revoking an administrator role. Revoke or rotate relevant sessions on role changes, and prevent bypass through user editing, backup restoration, deletion or username changes.
- Apply the entire multi-record operation in a single atomic state commit. Ensure Neon or Supabase compare-and-swap conflicts and local storage failures cannot leave partial links or reassignment.
- Test duplicate identities, role changes, authorization, disabled admins, password reset, both login modes, reassignments and history preservation, deletion/restore, concurrent writes and failure recovery. Do not deploy until existing accounts and a representative production-state migration have been verified.
