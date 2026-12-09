# Transport Hisab

A tenant-isolated MERN SaaS for Indian transport businesses to manage vehicles, trips, income, expenses, parties, drivers, accounting, reports and subscriptions.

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
- Freight advance/balance calculations and trip expense totals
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

Set secure JWT secrets and real MongoDB, CORS, Razorpay, Cloudinary and email values before deployment. Do not commit `.env`.

### Deploying the API to Vercel

The Express app is exported from `src/app.ts` for Vercel. Configure these environment variables in the Vercel project before deploying:

- `NODE_ENV=production`
- `MONGODB_URI`: a reachable MongoDB connection string (allow Vercel's network access in your MongoDB provider)
- `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`: separate, long random secrets
- `CLIENT_URL`: the deployed frontend origin

Use `.env.vercel.example` as a template only. Replace every placeholder with real values before importing it; never commit the completed environment file or share its secrets.

The `/api/health` endpoint does not require a database connection. Other `/api` endpoints connect on demand and return an API error if MongoDB is unavailable.

## Known limitations

MongoDB must be running for authentication and vehicle operations. Razorpay, Cloudinary and email integrations are deliberately feature-gated until credentials are configured. The remaining trip, ledger, reporting and super-admin modules should be added using the same tenant middleware and Decimal128 accounting conventions.
