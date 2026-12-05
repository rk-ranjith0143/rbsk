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

To apply schema changes to an existing project, rerun `supabase/schema.sql` in the Supabase SQL Editor. Admins can delete individual responses; the database policy enforces that permission.

Public account creation is disabled. To create the first administrator, add a user in Supabase **Authentication → Users**, then run this in the SQL Editor using that account's email:

```sql
update public.profiles
set role = 'admin'
where email = 'admin@example.com';
```

Only run this statement for a trusted account. Administrators can choose a role when creating accounts and edit account emails and roles in the website.

Administrators can create user accounts and choose whether each account is a team member or administrator. New accounts and password resets use the same configured default password, and users can sign in with it immediately. Configure the `DEFAULT_USER_PASSWORD` secret for both Edge Functions to `rbsk@123` in Supabase **Project Settings → Edge Functions → Secrets**. This shared password is easy to guess and gives the same credential to every account; use only if that risk is acceptable. The **Created users** page shows workspace accounts and their roles. From there, admins can edit account emails and roles, reset passwords to the default, or delete accounts. Deleting an account also deletes forms and responses associated with it. Admins cannot delete or demote the last administrator, or delete their own signed-in account. Administrators can also create, edit, and delete forms. When editing a form, admins can update its details and questions, including adding, removing, or changing questions. Checkbox questions support multiple choices, and existing yes/no checkbox questions are migrated to Yes/No choices when loaded. Add an **Age (calculated)** field and select a date question, such as Date of Birth, to show a read-only age in years, months, and days; it recalculates from the date whenever responses are viewed. Mark the date question required if a birth date must be provided. Admins can set optional default answers and lock them so respondents cannot change those answers when submitting or editing a response. Admins can manage reusable choice lists in the **Choice lists** page and copy their options into dropdown or checkbox questions; later list edits do not change forms that already copied the choices. Paste multiple newline-separated choices into the **Paste multiple choices** box and select **Add choices** to create separate options. New forms start with editable Name, Department, and Notes questions; admins can set optional default answers for each question. All signed-in users can fill out forms and view or edit responses. To apply these permissions to an existing project, run the updated [`supabase/schema.sql`](./supabase/schema.sql) in the Supabase SQL Editor; it is safe to rerun on an existing setup.

To prevent account creation outside the admin screen, disable **Allow new users to sign up** in Supabase **Authentication → Sign In / Providers**.

To enable admin account creation, deploy the [`admin-create-user` Edge Function](./supabase/functions/admin-create-user/index.ts) with the Supabase CLI:

```sh
npx supabase login
npx supabase functions deploy admin-create-user --project-ref ifijvgusffcvfkbnalpt
npx supabase functions deploy admin-manage-user --project-ref ifijvgusffcvfkbnalpt
```

The functions use Supabase's `SUPABASE_SERVICE_ROLE_KEY` and `DEFAULT_USER_PASSWORD` server-side secrets. Keep them in Supabase Edge Function secrets only; never add them to GitHub Pages variables or browser code.

## GitHub Pages deployment

In the repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions**. Add the repository Actions variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` under **Settings → Secrets and variables → Actions → Variables**. The workflow at `.github/workflows/deploy.yml` builds and deploys the site on pushes to `main`.

Add the deployed GitHub Pages URL to **Authentication → URL Configuration → Redirect URLs** in Supabase. Use the URL of the published site (including the repository path, if applicable).

The Supabase anon key is intended for browser use. Row-level security in the supplied schema protects the data; never put a Supabase service-role key in the website or its build variables.
