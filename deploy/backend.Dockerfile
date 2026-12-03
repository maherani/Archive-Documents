# Non-root Python 3.12 runtime for Archive-Documents core backend
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

# Install libmagic for real payload MIME/content inspection (FR-019)
RUN apt-get update \
    && apt-get install -y --no-install-recommends libmagic1 \
    && rm -rf /var/lib/apt/lists/*

# Create dedicated unprivileged user/group and isolated storage root outside any webroot
RUN groupadd --gid 10001 archive \
    && useradd --uid 10001 --gid 10001 --shell /usr/sbin/nologin --create-home archive \
    && mkdir -p /app /var/lib/archive-vault \
    && chown -R 10001:10001 /app /var/lib/archive-vault \
    && chmod 0750 /var/lib/archive-vault

WORKDIR /app

# Install backend dependencies from pyproject.toml
COPY backend/pyproject.toml /app/pyproject.toml
COPY backend/app /app/app
RUN pip install --upgrade pip \
    && pip install --no-cache-dir . \
    && chown -R 10001:10001 /app

# Copy Alembic configuration and migrations with proper ownership for UID 10001
COPY --chown=10001:10001 backend/alembic.ini /app/alembic.ini
COPY --chown=10001:10001 backend/alembic /app/alembic

USER 10001:10001

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
