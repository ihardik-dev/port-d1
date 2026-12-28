import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import OperationalError, SQLAlchemyError

from backend.app.database import database_engine
from backend.app.routers import journeys


logger = logging.getLogger("uvicorn.error")


def check_database() -> None:
    with database_engine.connect() as connection:
        connection.execute(text("SELECT 1"))


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Only probe during startup. Uvicorn begins serving after the check passes.
    for attempt in range(12):
        try:
            await asyncio.to_thread(check_database)
        except OperationalError:
            if attempt == 11:
                raise
            if attempt == 0:
                logger.info("Waiting for Postgres to accept connections.")
            await asyncio.sleep(1)
        else:
            break
    yield


app = FastAPI(title="Delhi Metro Journey Planner", lifespan=lifespan)
app.include_router(journeys.router)


@app.exception_handler(OperationalError)
async def database_unavailable(_request: Request, _error: OperationalError) -> JSONResponse:
    logger.warning("Database operation failed while serving a request.", exc_info=_error)
    return JSONResponse(
        status_code=503,
        content={"detail": "The database is temporarily unavailable. Try again in a few seconds."},
        headers={"Retry-After": "3"},
    )


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/ready")
def ready() -> dict[str, str]:
    try:
        check_database()
    except SQLAlchemyError as error:
        raise HTTPException(
            status_code=503,
            detail={"status": "not ready", "database": "unavailable"},
        ) from error

    return {"status": "ready", "database": "ok"}
