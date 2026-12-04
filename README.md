# RBSK Dashboard

A forms and submissions dashboard hosted on GitHub Pages, with Supabase providing authentication and shared storage.

## Local development

1. Create a Supabase project.
2. In the Supabase SQL Editor, run [`supabase/schema.sql`](./supabase/schema.sql).
3. Copy `.env.example` to `.env.local` and set your Supabase project URL and publishable anon key.
4. Install dependencies and start the development server:

   ```sh
   npm install
   npm run dev
   ```

New accounts receive the `user` role. To grant the first administrator role, create an account, then run this in the Supabase SQL Editor using that account's email:

```sql
update public.profiles
set role = 'admin'
where email = 'admin@example.com';
```

Only run this statement for a trusted account. Role changes are not available in the website.

Administrators can create and delete forms. All signed-in users can fill out forms and view or edit responses. To apply these permissions to an existing project, run the updated [`supabase/schema.sql`](./supabase/schema.sql) in the Supabase SQL Editor; it is safe to rerun on an existing setup.

## GitHub Pages deployment

In the repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions**. Add the repository Actions variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` under **Settings → Secrets and variables → Actions → Variables**. The workflow at `.github/workflows/deploy.yml` builds and deploys the site on pushes to `main`.

Add the deployed GitHub Pages URL to **Authentication → URL Configuration → Redirect URLs** in Supabase. Use the URL of the published site (including the repository path, if applicable).

The Supabase anon key is intended for browser use. Row-level security in the supplied schema protects the data; never put a Supabase service-role key in the website or its build variables.
