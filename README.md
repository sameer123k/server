# Transport Hisab

A tenant-isolated MERN SaaS for Indian transport businesses to manage vehicles, trips, income, expenses, parties, drivers and balances.

## Architecture

- `client/`: React 19, Vite, Tailwind CSS, React Router, TanStack Query
- `server/`: Express, TypeScript, Mongoose, MongoDB
- Tenant isolation: every business record is scoped by `tenantId`; API tenant context comes only from the authenticated membership.
- Financial records use MongoDB `Decimal128`; corrections must be reversible audit entries.
- Authentication uses HTTP-only access and refresh cookies with refresh-token rotation.

## Implemented baseline

- Business registration and login
- Membership roles and tenant authorization
- Vehicle CRUD with pagination, search and archival
- Trip creation, editing, soft deletion, search, POD status, and vehicle assignment
- Route-leg freight, expense, commission and net-balance calculations
- Pending/cleared balance management and same-route vehicle comparison
- Responsive dashboard and vehicle UI
- Central validation and error handling
- Environment templates and health endpoint

## Development

Requirements: Node.js 20+, MongoDB 7+.

```powershell
cd server
npm.cmd install
copy .env.example .env
npm.cmd run dev
```

In a second terminal:

```powershell
cd client
npm.cmd install
npm.cmd run dev
```

Open `http://127.0.0.1:5173`.

## Production build

```powershell
npm.cmd install
npm.cmd run build
```

Set `NODE_ENV=production`, a reachable MongoDB URI, the deployed frontend origin, and separate random JWT secrets of at least 32 characters before deployment. Production startup rejects missing or placeholder values. Do not commit `.env`.

### Deploying the API to Vercel

Import the repository as a separate Vercel project and set its Root Directory to `server`. Vercel detects the Express app exported from `src/app.ts`; no custom output directory is required. Configure these environment variables in the Vercel project before deploying:

- `NODE_ENV=production`
- `MONGODB_URI`: a reachable MongoDB connection string (allow Vercel's network access in your MongoDB provider)
- `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`: separate, long random secrets
- `CLIENT_URL`: the deployed frontend origin

The included `api/index.ts` and `vercel.json` route all server requests through the Express app. After changing environment variables, redeploy the API project (do not only redeploy the client).

Use `.env.vercel.example` as a template only. Replace every placeholder with real values before importing it; never commit the completed environment file or share its secrets. Rotate any credentials that were previously copied into that template.

The `/api/health` endpoint does not require a database connection. Other `/api` endpoints connect on demand and return an API error if MongoDB is unavailable.

## Known limitations

MongoDB must be reachable for authentication and protected API operations. The remaining ledger and super-admin modules should use the same tenant middleware and Decimal128 accounting conventions.
# Transport Hisab API

Owner-only super-admin access uses `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD_HASH`.
Set these values in the server environment before starting the API. Generate the hash
with bcrypt using 12 rounds; there is no public super-admin registration endpoint.
