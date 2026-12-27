# Delhi Metro Route Planner

[Open the live planner](https://delhi-metro-route-planner.pages.dev/)

Compare the fastest route and the route with the fewest transfers, then follow the itinerary on a schematic or satellite map. Travel times are estimates based on the Delhi Metro GTFS snapshot and exclude the initial train wait.

## Run locally

Use Python 3.12 or later, Node.js 24, and Docker. Put the GTFS files in `data/raw/gtfs/` before importing. See [the data notes](data/README.md) for the feed layout.

From the repository root:

```sh
docker compose up -d --wait db
python -m pip install -r backend/requirements.txt
python -m alembic upgrade head
python -m backend.app.import_stations
python -m uvicorn backend.app.main:app --reload
```

In a second terminal:

```sh
cd frontend
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173/). Vite forwards `/stations` and `/journeys` to the local API on port 8000.

## Deploy

The production frontend runs on Cloudflare Pages. Railway hosts FastAPI and PostgreSQL in the `delhi-metro-route-planner` project. Deployments are uploaded manually.

1. From the repository root, link the Railway CLI to the production project and run `railway up --service metro-api --environment production`. The Dockerfile runs Uvicorn on Railway's `PORT`. The API uses the private Postgres `DATABASE_URL`, runs Alembic migrations before deployment, and checks `/ready` before accepting traffic. For a fresh database, run the GTFS import with a private tunnel or temporary TLS-enabled database connection.
2. In the Cloudflare Pages project, set the production `METRO_API_ORIGIN` to the Railway API's HTTPS origin. The Pages function forwards `/stations` and `/journeys` to that origin.
3. From `frontend`, run `npm ci`, `npm run build`, then `npx wrangler pages deploy dist --project-name delhi-metro-route-planner --branch main`. Run the upload from `frontend` so Wrangler includes the `functions` directory.

Verify that station autocomplete and the example route work on the public site. Both Railway services have idle sleep enabled, so the first request after inactivity may take longer.

## Checks

```sh
python -m unittest discover -s tests
npm --prefix frontend run build
npm --prefix frontend run lint
```
