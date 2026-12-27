FROM python:3.13-slim

WORKDIR /app
COPY apps/api/requirements.lock ./requirements.lock
RUN --mount=type=cache,target=/root/.cache/pip pip install -r requirements.lock
COPY apps/api/pyproject.toml ./
COPY apps/api/src ./src
RUN pip install --no-cache-dir --no-deps .
RUN useradd --system --no-create-home app
USER app

EXPOSE 8000
CMD ["uvicorn", "cricverse.main:app", "--host", "0.0.0.0", "--port", "8000"]
