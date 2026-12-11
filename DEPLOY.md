# Connect Blueprint Designer to Supabase and Vercel

## 1. Open the code and try it locally

1. Extract the ZIP. Open the inner folder containing `index.html`, `package.json`, `api`, and `supabase` in VS Code.
2. Open Terminal → New Terminal and run `npm.cmd start` on Windows. This project uses Node's built-in static server and needs no dependency installation for local demo mode.
3. Open http://localhost:4173. Try the construction stages, switch themes, and open Templates. Choose a layout, select a room, add furniture and open **3D view**. Orbit by dragging and zoom with the wheel.
4. The local static server serves pages and the built-in assistant. Use a Vercel deployment for the full cloud integration.

## 2. Upgrade the existing Supabase project

1. Open the Supabase dashboard. For a new deployment, choose **New project**, select your organization and region, set a database password and wait for provisioning. For an upgrade, select the project used by your current Blueprint Designer deployment. For an upgrade, confirm the project reference matches the hostname in the existing Vercel `SUPABASE_URL`.
2. Open **Table Editor**. Look for `projects`, `profiles`, and `ai_usage`. In **SQL Editor → New query**, run this read-only check:

```sql
select to_regclass('public.projects') as projects,
       to_regclass('public.profiles') as profiles,
       to_regclass('public.ai_usage') as ai_usage;
select routine_name from information_schema.routines
where routine_schema = 'public' and routine_name like '%quota%';
```

3. Open the `supabase/migrations` folder in VS Code. For an existing working v7 database with Qwen quota already installed, run **only `20261212000000_profile.sql`**. If your existing project predates Qwen, first run `20261203000000_qwen.sql`. For an empty database, run `20261129000000_blueprint_init.sql`, then the Qwen migration, then the new profile migration. Copy the entire contents of each required file into a fresh SQL Editor query and click **Run**. Wait for success before starting the next one.
4. Refresh Table Editor. You should see `designer_profiles`. A row appears when a signed-in user saves their profile. Profile photos are resized before saving with the private profile row. The migration also adds the authenticated self-deletion function. Existing projects remain in the same `projects` table.
5. Open **Authentication → Sign In / Providers** and enable Email. Choose your email confirmation preference. For confirmation or recovery emails sent to real users, configure an SMTP provider in Supabase Auth and test delivery.
6. Open the project's **Connect** dialog or **Settings → API Keys**. Copy the **project URL** and **publishable key**. The legacy `anon` key also works. The project's publishable key goes in the environment variable named `SUPABASE_ANON_KEY`. Use only a public client key here because the app returns it to the browser.

## 3. Connect the updated source to the existing Vercel project

1. For a first deployment, create a Git repository with the extracted project contents, push it to GitHub, then choose **Add New → Project** in Vercel and import that repository. For an upgrade, in Vercel open your **existing project → Settings → Git**. Note the connected repository and production branch. In Settings, also check the **Root Directory**. Use that same repository, branch and project to retain your domain.
2. Copy the contents of the extracted folder into that root in your repository, including the updated `js`, `css`, `api`, `supabase`, and HTML files. The configured root should contain `index.html` and `vercel.json` directly. Keep your repository's Git history and unrelated files.
3. Under **Settings → Build and Deployment**, choose **Other** as the framework preset. Leave the build command empty and serve the project root (`.`) as the output directory. Vercel detects the handlers under `api/` as Functions.
4. In **Settings → Environment Variables**, check the existing values and add any missing ones. Select **Production**. Enable Preview only for the environment you intend to test.

| Variable | Value for this app |
| --- | --- |
| SUPABASE_URL | Your existing Supabase project URL, such as https://PROJECT-REF.supabase.co |
| SUPABASE_ANON_KEY | The same project's publishable or legacy anon key |
| QWEN_API_KEY | Your Alibaba Cloud Model Studio API key. Mark it Sensitive |
| QWEN_BASE_URL | OpenAI-compatible base URL for the key's region/workspace, ending in /compatible-mode/v1. The function appends /chat/completions |
| QWEN_MODEL | Optional. Defaults to qwen-plus. Use a text model enabled for your key with JSON output support |
| AI_DAILY_LIMIT | Optional. Default 100 attempted requests per signed-in user in 24 hours |

5. In Alibaba Cloud Model Studio, choose your region/workspace, enable the desired Qwen model and create an API key. Copy the matching base URL from the official endpoint table linked below. Keep the Qwen key in Vercel's server environment. Leave `js/config.js` empty for normal Vercel deployment.
6. In VS Code **Source Control**, review the project changes, commit them, then push to the connected production branch. In **Vercel → Deployments**, open the deployment for that specific commit. Wait for **Ready**. If the commit was already deployed before you changed environment variables, select that deployment's menu → **Redeploy**. Redeploying an older commit would serve the previous app.
7. If you use Vercel CLI instead of Git integration, open a terminal at the extracted project root and run `npx.cmd vercel link`. Choose your existing team and project. Verify the project name, then run `npx.cmd vercel --prod`. This publishes to that project's production domain.

## 4. Set up sign-in, email change and password recovery

1. Copy the stable production URL from **Vercel → Project → Domains**.
2. In **Supabase → Authentication → URL Configuration**, set **Site URL** to that origin.
3. Add the following **Redirect URLs**, replacing YOUR-DOMAIN with your actual domain, and save:

   - https://YOUR-DOMAIN/login.html?confirmed=1
   - https://YOUR-DOMAIN/login.html?reset=1

4. If you use a separate staging deployment, add its exact callback URLs too. With secure email change enabled, users may need to confirm from both inboxes.

## 5. Verify the deployment

1. Visit `https://YOUR-DOMAIN/api/health`. With both services configured, expect `ok: true`, a reachable Supabase project and the projects table found. This endpoint checks configuration. A signed-in AI request is the test of your Qwen credentials.
2. Sign in with an existing account and open one of its saved projects. Open **Profile**, update the name and photo, and click **Save changes**. Use a second browser to verify they load from Supabase.
3. Open the editor chat. Try **“What size is the living room?”** for advice. Then try **“Rename the living room to Family Lounge”** for an edit. Check the response source and verify the room label changed. The app sends Qwen a bounded plan summary and validates proposed edits locally.
4. Toggle the theme, navigate between pages, and reopen the site. Select an item in the furniture palette, place it in a room, rotate it, then open **3D view** to inspect it. Blueprint mode retains technical plan symbols.
5. Test account deletion only with a disposable account you create for this purpose. Save a test plan, open Profile, type DELETE, and confirm. Check that the test user and its associated rows were removed.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Local workspace appears after deploying | Check /api/config, the Vercel Root Directory and environment scope. Redeploy the updated commit, then retry in a new browser session. |
| Profile unavailable or delete function missing | Run the profile migration on the same project named by SUPABASE_URL. Check that the signed-in session is valid. |
| Confirmation links land on the wrong page | Check the stable Site URL, both redirect URLs and your Supabase email template. |
| Built-in assistant replies on production | Sign in, check /api/health, then check the /api/ai Function logs. Verify the quota migration, remaining allowance, matching key region, and model access. |
| Vercel serves the old design | Check deployment commit and production domain assignment, then refresh the page to update cached assets. |

Official references: [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys) · [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls) · [Vercel build settings](https://vercel.com/docs/builds/configure-a-build) · [Vercel environment variables](https://vercel.com/docs/environment-variables) · [Qwen endpoints](https://www.alibabacloud.com/help/en/model-studio/compatibility-of-openai-with-dashscope)

