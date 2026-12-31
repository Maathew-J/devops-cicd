# DM Sim Labs Backend

Express REST API for the DM Sim Labs frontend. The project uses SQLite through Node's built-in `node:sqlite` module, so all persistent data is stored in a SQL database file.

## Run

```powershell
cd "C:\Users\ranji\Downloads\DM backend"
npm.cmd start
```

The server reads [`.env`](./.env), creates the database from [`src/db/schema.sql`](./src/db/schema.sql), and seeds demo data automatically when the database is empty.

For a clean demo database:

```powershell
npm.cmd run seed -- --force
```

## Demo accounts

| Role | Email | Password |
| --- | --- | --- |
| Student | `student@dmsimlabs.edu` | `student123` |
| Teacher | `teacher@dmsimlabs.edu` | `teacher123` |
| Admin | `admin@dmsimlabs.edu` | `admin123` |

## Main endpoints

- `GET /health`
- `POST /api/auth/login`
- `POST /api/auth/register`
- `GET /api/auth/me`
- `GET /api/dashboard`
- `GET /api/wallet`
- `GET|POST|PATCH|DELETE /api/campaigns`
- `GET|POST|PATCH|DELETE /api/ads`
- `GET|POST|PATCH|DELETE /api/keywords`
- `GET|POST|PATCH|DELETE /api/audiences`
- `GET /api/learning`
- `GET /api/admin/overview`

Protected endpoints require:

```text
Authorization: Bearer <token>
```

