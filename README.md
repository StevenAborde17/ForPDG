# ForPDG — PDG Scrim VODs

A lightweight shared library for PDG scrimmage recordings. The site stores YouTube video IDs and match details in Supabase; the videos remain hosted by YouTube.

## Set up the backend

1. Create a project at [supabase.com](https://supabase.com/).
2. In the Supabase dashboard, open **SQL Editor**, paste in [`supabase.sql`](./supabase.sql), and run it.
3. Use `authorized_submitters` as the admin-managed approval list. Add members only after they register; see [Approving team accounts](#approving-team-accounts) below.
4. In **Project Settings → API**, copy the Project URL and the publishable (or legacy `anon`) key into [`config.js`](./config.js), and set `siteUrl` there to your deployed website URL. These browser values are public; row-level security protects the VOD library. Never put a `service_role` key in this website.
5. In **Authentication → URL Configuration**, set the Site URL to your deployed website URL and add it to the allowed redirect URLs. Add `http://localhost:8000/**` there only if you also need local development; confirmation emails always redirect to `siteUrl`, even when sign-up starts from localhost.
6. In **Authentication → Providers → Email**, enable email/password sign-up. If email confirmation is enabled, new members must confirm their email before they can sign in.

### Approving team accounts

The updated `supabase.sql` seeds `stevenkeilaborde@gmail.com` as the first admin and approves that email for library access. Run the updated SQL in Supabase to apply this; it does not change the hosted project until you run it.

Members create accounts in the registration modal and choose their own passwords. After registration (and email confirmation, if enabled), sign in as the admin and use **Manage team access** on `mainpage.html` to approve or revoke an email. Admins can also approve an address before the person registers.

The admin panel lists registered accounts that have not been approved yet, including whether each person has confirmed their email. Admins can approve a request or reject it; rejection keeps the Supabase account but denies access to the hub. The list is populated by a database trigger and is visible only to admins. Run the updated `supabase.sql` to create and backfill this registration list; accounts registered before that SQL is applied are included by the backfill.

Admins can read every archive, upload VODs to either division, edit VOD titles, manage approved accounts and archive assignments, and delete any VOD. Approved non-admin accounts are Archivists: they can upload to either division, view only the Main and/or Academy archives assigned by an admin, and cannot edit or delete VODs. New Archivists have no archive-view access until an admin assigns at least one division in **Manage team access** on the hub. These restrictions are enforced by Supabase row-level security, not just by hidden page links.

The admin panel changes the `authorized_submitters` and `archivist_divisions` tables and reads the admin-only `registered_accounts` list; approvals can also be managed from the Supabase SQL Editor.

```sql
delete from public.authorized_submitters
where email = 'member@example.com';
```

If you already ran an earlier version of `supabase.sql`, run the updated file again to create the admin and archivist-assignment tables, seed the first admin, add the VOD division column, and replace the old public-read policy. Existing VODs are assigned to Main by default. Admin accounts are not self-manageable from the website; only a project owner running SQL can add or remove admins.

## Run locally

After setting up `config.js`, run the Node.js server from the project root:

```sh
node app.js
```

Open `http://localhost:8000/` (served from `public/splashindex.html`) to log in. The splash clears any remembered Supabase session, so users must explicitly sign in or register before reaching the hub. After approval, members arrive at `/mainpage`, where the upload form's **Team archive** dropdown selects Main or Academy. Open `/main` or `/acad` to view each separate VOD list. The public URLs omit `.html`; old `.html` links redirect to the clean paths. Keep the terminal running while you use the site; press Ctrl+C to stop the server. The server uses Node.js built-ins, so no package installation is required. Set the `PORT` environment variable if you need a different port. The Node server also serves the PDG logo asset from the project root.

The opponent and map fields suggest previously saved values for the selected team, while still allowing new text. Optional match dates use `MM/DD/YYYY`.

For deployment, run this Node.js server on a host that supports Node apps and use the deployed site URL in Supabase's authentication URL settings.

### Deploy to Vercel

Import this GitHub repository into Vercel. The included `vercel.json` builds a static output containing the pages and their shared assets; Vercel serves `index.html` at `/`. Set the Vercel production branch to the branch you want to publish. Pushes to that branch deploy automatically, and pull requests get preview deployments.

The browser uses the Supabase project URL and publishable (or legacy `anon`) key from `config.js`. Set the deployed domain as the Supabase Site URL and add it to the allowed redirect URLs. Never put a `service_role` key in the client configuration.

## Access and privacy

The splash page is public, but the hub and VOD pages require an approved account. The `authorized_submitters` table is the admin-managed approval list, and `archivist_divisions` stores which libraries each Archivist can view. Only admins can delete VODs. YouTube videos must also be playable to approved viewers (for example, Unlisted videos can be embedded, while Private videos generally cannot be viewed by people who lack YouTube access).
