FROM postgres:18-trixie
RUN apt-get update && apt-get install -y --no-install-recommends postgresql-18-postgis-3 && rm -rf /var/lib/apt/lists/*
COPY db/migrations /opt/resqksd/migrations
COPY db/roles /opt/resqksd/roles
COPY portable/db/initialize.sh /docker-entrypoint-initdb.d/20-resqksd.sh
COPY portable/db/synthetic.sql /opt/resqksd/synthetic.sql
