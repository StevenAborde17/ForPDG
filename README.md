# ForPDG — PDG Scrim VODs

A lightweight shared library for PDG scrimmage recordings. The site stores YouTube video IDs and match details in Supabase; the videos remain hosted by YouTube.

## Set up the backend

1. Create a project at [supabase.com](https://supabase.com/).
2. In the Supabase dashboard, open **SQL Editor**, paste in [`supabase.sql`](./supabase.sql), and run it.
3. Add each approved submitter's email in lowercase from the SQL Editor:

   ```sql
   insert into public.authorized_submitters (email)
   values ('you@example.com');
   ```

   Repeat for each team member allowed to add VODs. Only these emails can submit; anyone who has the website URL can browse the VOD library.
4. In **Project Settings → API**, copy the Project URL and the publishable (or legacy `anon`) key into [`config.js`](./config.js). These browser values are public; row-level security in the SQL policies protects writes. Never put a `service_role` key in this website.
5. In **Authentication → URL Configuration**, set the Site URL to your local or deployed website address and add that address to the allowed redirect URLs. Enable email sign-in so approved submitters can receive magic links.

## Run locally

After setting up `config.js`, run the Node.js server from the project root:

```sh
node app.js
```

Open `http://localhost:8000/`. Keep the terminal running while you use the site; press Ctrl+C to stop the server. The server uses Node.js built-ins, so no package installation is required. Set the `PORT` environment variable if you need a different port. The Node server also serves the PDG logo asset from the project root.

For deployment, run this Node.js server on a host that supports Node apps and use the deployed site URL in Supabase's authentication URL settings.

## Access and privacy

Browsing is public to anyone who knows the site URL. Adding a VOD requires signing in with an email listed in `authorized_submitters`. VOD records are not editable or deletable from the website; manage records and the submitter list in Supabase. YouTube videos must also be playable to viewers (for example, Unlisted videos can be embedded, while Private videos generally cannot be viewed by people who lack YouTube access).
