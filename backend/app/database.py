import os

from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker


DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg://metro_user:metro_local_password@127.0.0.1:5433/metro_routes",
)

database_url = make_url(DATABASE_URL)
if database_url.drivername in {"postgres", "postgresql"}:
    database_url = database_url.set(drivername="postgresql+psycopg")

connect_args = {"connect_timeout": 2} if database_url.get_backend_name() == "postgresql" else {}
database_engine = create_engine(database_url, pool_pre_ping=True, connect_args=connect_args)

SessionLocal = sessionmaker(bind=database_engine)
