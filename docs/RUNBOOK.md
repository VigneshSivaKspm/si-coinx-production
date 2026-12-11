# SI Coin Operations & Deployment Runbook

This guide covers local development workflows, the Firebase database, security configurations, and common troubleshooting procedures.

---

## 1. Quick Start (Local Development)

### 1.1 Prerequisites
- **Node.js**: v18.0.0 or higher (v20+ recommended)
- **npm**: v9.0.0 or higher
- **Git**

### 1.2 Installation & Build
```bash
# Clone the repository
git clone https://github.com/your-org/sicoin.git
cd sicoin

# Install all workspace dependencies
npm install

# Build shared types and calculation engine
npm run build -w packages/shared

# Copy .env.example to .env and fill it in, then generate the data model types
npm run db:generate -w backend

# Seed the database with administrative accounts, pricing, and ecosystem data
npm run db:seed -w backend
```

### 1.3 Running Development Servers
In separate terminal windows (or using a process manager):

```bash
# Terminal 1: Start Backend API (runs on http://localhost:5000)
npm run dev -w backend

# Terminal 2: Start Frontend Web Client (runs on http://localhost:3000)
npm run dev -w apps/web
```

---

## 2. Bootstrapped Staff Accounts

The seed script (`backend/prisma/seed.ts`) creates one staff account per administrative RBAC tier. It creates no customer
accounts, balances, orders, tickets or announcements.

| Role | Email | Access Level |
|---|---|---|
| **Super Admin** | `admin@sicoin.org` | Full control of `/admin`, users, and audits |
| **Finance Manager** | `finance@sicoin.org` | Reference pricing and tokenomics allocations |
| **Content Editor** | `editor@sicoin.org` | Announcements, FAQs, roadmap, ecosystem |
| **Support Agent** | `support@sicoin.org` | Customer support queue and tickets |

Passwords come from `INITIAL_*_PASSWORD` in `.env`; if unset they are generated randomly and printed once at the end
of seeding. Ecosystem partner API credentials are also generated at seed time and printed once.

> [!CAUTION]
> In production deployments, change all default passwords immediately and configure dedicated MFA/SSO according to organizational security policy.

---

## 3. Email & Local Development Mailbox

During local development, no third-party SMTP server (e.g., SendGrid, AWS SES) is required:
1. When a user registers or triggers a password reset, the token and formatted email are intercepted by an in-memory development mailer.
2. With `NODE_ENV=development`, open `http://localhost:5000/api/v1/auth/dev-mailboxes` to view generated verification and reset links.
3. In production, configure standard SMTP environment variables:
   ```ini
   SMTP_HOST=smtp.sendgrid.net
   SMTP_PORT=587
   SMTP_USER=apikey
   SMTP_PASS=your-sendgrid-key
   SMTP_FROM="SI Coin Support <support@sicoin.org>"
   ```

---

## 4. Production Deployment

The website and API deploy together to Vercel. See **Deploying to Vercel** in the [README](../README.md).

---

## 5. Environment Variables Reference

All website and backend settings live in one `.env` file in the project root. Every variable is listed and explained in
[.env.example](../.env.example).

---

## 6. Operational Procedures & Troubleshooting

### 6.1 Database Seed
The data is in Firebase Firestore, in the collections starting with `db_`. To add the baseline data to an empty database:
```bash
npm run db:seed
```

### 6.2 Stale Price Alerts on UI
If the calculator or hero banner indicates `PRICE_STALE`:
1. Log in to the Admin Panel (`/admin`) as `admin@sicoin.org` or `finance@sicoin.org`.
2. Navigate to **Pricing & Reference** (`/admin/pricing`).
3. Enter the current verified reference rate, provide an administrative justification note (e.g., "Regular market review"), and click **Publish Update**.
4. The calculation engine will immediately acknowledge the fresh timestamp.

### 6.3 Verifying Audit Integrity
To verify the audit log:
```bash
# View recent administrative changes via curl or API client:
curl -b cookies.txt http://localhost:5000/api/v1/admin/audit-logs
```
Every change record displays the authenticated user, the exact JSON diff of modified attributes, and the originating IP address.
