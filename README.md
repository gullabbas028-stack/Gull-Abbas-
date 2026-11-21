# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js

## Portfolio admin dashboard

The public portfolio remains a Vite/React application. `/admin/login` is served by
the existing SPA and its `/api/*` requests run as Vercel Node serverless functions.
Content is stored in MongoDB Atlas; uploaded files are stored in Cloudinary.

### Required server-side environment variables

Configure these only in a private local `.env.local` file and in the Vercel project's
Environment Variables settings. Do not prefix them with `VITE_`.

| Variable | Purpose |
| --- | --- |
| `ADMIN_EMAIL` | The single allowed administrator email |
| `ADMIN_PASSWORD_HASH` | bcrypt hash of the admin password (never the plain password) |
| `MONGODB_URI` | MongoDB Atlas connection string |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret; server only |

Use the exact `MONGODB_URI` variable name. Keep `.env.local` out of Git. If any real
credentials were placed in a tracked example/config file, revoke and rotate them,
replace that file's values with placeholders, and remove the secret from Git history.
Do not upload the old credential-bearing file to Vercel or copy its values into this
documentation.

Create a bcrypt hash locally using the hidden-input helper, then store only the
resulting hash as `ADMIN_PASSWORD_HASH`. From an interactive PowerShell terminal:

```powershell
npm run hash:admin-password
```

### Local development

1. Add the six variables above to a private `.env.local` file. Use rotated credentials
   and a MongoDB database/user with the minimum required access.
2. In one terminal run `npm run api:dev`.
3. In another terminal run `npm run dev` and open `http://localhost:3000`.
4. Visit `/admin/login`. The first database-backed public/admin request copies the
   existing bundled projects, skills, experience, and profile into collections only
   when each corresponding collection is empty; it never replaces existing records.

The local Vite server proxies `/api` to the Express adapter in `server/local.ts`.
Without valid environment variables the public site retains its existing bundled
content, while admin/database operations return explicit configuration errors.

### Vercel preview and production

1. Connect the existing repository/project in Vercel and keep the current domain and
   Vite framework/build settings. The included rewrite serves the SPA for `/admin/*`;
   API functions remain under `/api/*`.
2. Add all six variables in Vercel Project Settings → Environment Variables for
   Preview and Production. Do not rely on local environment files being deployed.
3. Deploy a Preview first. Verify login, unauthorized API rejection, logout, content
   CRUD, file uploads, resume download, contact submissions, and existing portfolio
   sections before promoting to Production.
4. Do not use production Atlas/Cloudinary credentials for untrusted preview branches.

The admin password is not seeded into MongoDB and there is no public registration.
Admin sessions use an HTTP-only, SameSite=Strict cookie. Login attempts and contact
submissions are rate-limited using MongoDB TTL records.js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```

You can also install [eslint-plugin-react-x](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```
