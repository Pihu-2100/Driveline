# Driveline — Car Dealership Inventory

A full-stack car dealership inventory system with authentication, role-based access (USER / ADMIN), a live vehicle catalog, purchase flow, and admin controls for add / update / delete / restock.

## Technologies

- **Frontend:** React 19, TanStack Start (Router + Server) on Vite, Tailwind CSS v4, shadcn/ui, TanStack Query
- **Backend:** Lovable Cloud (managed Postgres + Auth + serverless)
- **Auth:** Email/password + Google (managed OAuth, JWT-based sessions, bcrypt password hashing handled by the platform)
- **Validation:** Zod
- **Language:** TypeScript

## Features

- Register / sign in with email + password, or Google
- Public landing page + protected `/dashboard`
- Browse all vehicles with instant client-side search (make / model / category)
- Purchase button; disabled and labelled "Sold out" when quantity is 0
- Vehicle images on every card (admin can set an image URL)
- Wishlist: heart toggle per vehicle + "Wishlist only" filter
- Cart: add to cart, quantity +/- , remove, live total, and checkout (decrements stock per unit)
- Admin-only controls: add, update, delete, restock
- New signups automatically get the `USER` role; grant `ADMIN` from the backend dashboard

## Routes & Endpoints

Because this app runs on TanStack Start + Lovable Cloud, "endpoints" are database operations (RLS-protected) and stored procedures rather than a separate Express API. Equivalents:

| Original spec                       | Implementation                                                  |
|-------------------------------------|-----------------------------------------------------------------|
| `POST /api/auth/register`           | `supabase.auth.signUp` — trigger auto-creates `user_roles` row  |
| `POST /api/auth/login`              | `supabase.auth.signInWithPassword`                              |
| `GET  /api/vehicles`                | `SELECT * FROM vehicles` (public read via RLS)                  |
| `GET  /api/vehicles/search`         | Client-side filter over the vehicles query                      |
| `POST /api/vehicles` (admin)        | `INSERT INTO vehicles` gated by RLS `has_role(uid,'admin')`     |
| `PUT  /api/vehicles/:id` (auth)     | `UPDATE vehicles` gated by RLS                                  |
| `DELETE /api/vehicles/:id` (admin)  | `DELETE FROM vehicles` gated by RLS                             |
| `POST /api/vehicles/:id/purchase`   | `rpc('purchase_vehicle', {...})` — atomic decrement, auth required |
| `POST /api/vehicles/:id/restock`    | `rpc('restock_vehicle', {...})` — admin-only, checked in SQL    |

## App Routes

- `/` — landing page
- `/auth` — sign in / register (email + Google)
- `/dashboard` — inventory (protected)

## Roles

Roles live in the `user_roles` table (never on the profile). A `SECURITY DEFINER` function `has_role(uid, role)` powers RLS checks safely. To promote a user to ADMIN, open the backend dashboard and insert a row:

```sql
INSERT INTO public.user_roles (user_id, role) VALUES ('<user-uuid>', 'admin');
```

## Run Locally (from the downloaded zip)

1. Unzip the archive and open the folder in a terminal.
2. Install dependencies and start the dev server:

```sh
npm install
npm run dev       # http://localhost:8080
npm run build     # production build
npm run preview   # preview the production build
```

Requires Node.js 20+ (Node 22 recommended).

### Environment

The zip includes a `.env` file with the backend connection values:

```
VITE_SUPABASE_URL=...
VITE_SUPABASE_PUBLISHABLE_KEY=...
VITE_SUPABASE_PROJECT_ID=...
```

**Sign-in locally:** email + password works out of the box (accounts are auto-confirmed, no email step). Google sign-in only works on the hosted app URL, not `http://localhost`.

These are publishable (client-safe) keys and point at the same hosted database used by the live app, so **all features — auth, vehicles, wishlist, cart, purchase, restock — work immediately after `npm install && npm run dev`**. No database setup, no migrations to run.

### Using your own database instead

If you want a private backend, create a new Supabase project, run the SQL files in `supabase/migrations/` in order (they create the tables, RLS policies, roles and the `purchase_vehicle` / `restock_vehicle` functions plus seed vehicles), then replace the three values in `.env` with your project's URL, publishable key and project id.

To make yourself an admin, insert a row into `user_roles` (see Roles above).


## Testing

Automated tests are not shipped in this build. To test manually:

1. Register a new account on `/auth` → you are signed in as USER.
2. Try to purchase a vehicle with `Quantity > 0` — quantity decrements.
3. Try to purchase a "Sold out" vehicle — button is disabled.
4. Promote yourself to ADMIN via the SQL above → refresh → Add / Update / Delete / Restock buttons appear.

## AI Usage

This project was scaffolded end-to-end with **Lovable AI**:

- Database schema, RLS policies, and stored procedures (`purchase_vehicle`, `restock_vehicle`, `has_role`) authored via AI-generated Postgres migrations.
- All React routes, dashboard UI, and auth flow generated by AI.
- Google OAuth wired through Lovable's managed provider — no manual credentials required.
- Design system uses semantic Tailwind tokens generated in `src/styles.css`.
