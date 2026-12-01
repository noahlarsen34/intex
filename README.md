# Shared PostgreSQL database

The app uses Knex with PostgreSQL. Configure `DATABASE_URL` in `.env.local` for local
development, or set it as an environment variable in the hosting service. Use the
same database URL for each deployed app instance so everyone shares the same data.

```env
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DATABASE
PGSSL=true
```

Use `PGSSL=false` only for a local PostgreSQL server without TLS. Keep `.env.local`
private and do not commit database credentials. The connection is available in
Express handlers as `req.app.locals.db`; database tables and data-backed routes
still need to be added for specific features.
