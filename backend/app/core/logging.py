"""Structured (JSON) logging configuration.

Every log line is a single JSON object with a stable schema so production logs
can be queried by event, user id, provider, error code, etc.:

    {"ts": "...", "level": "INFO", "logger": "...", "message": "...", "event": "analysis", ...}

Fields are attached via `logger.info("...", extra={...})`; the formatter only
picks the allow-listed fields below (never arbitrary attributes).
"""

import json
import logging
import sys
from datetime import UTC, datetime

# Allow-listed structured fields that may appear in `extra={...}`.
_EXTRA_FIELDS = (
    "event",
    "user_id",
    "provider",
    "status_code",
    "error_code",
    "category",
    "attempt",
    "max_retries",
    "delay_s",
    "response",
    "analysis_id",
    "comparison_id",
    "duration_ms",
    "size_bytes",
    "mime_type",
    "extension",
    "cache",
    "reason",
    "method",
)


class JsonFormatter(logging.Formatter):
    """Render log records as one-line JSON objects."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, object] = {
            "ts": datetime.now(UTC).isoformat(timespec="milliseconds"),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        for field in _EXTRA_FIELDS:
            value = getattr(record, field, None)
            if value is not None:
                payload[field] = value
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, default=str)


def setup_logging(level: int = logging.INFO) -> None:
    """Install the JSON formatter on the root logger (single stdout handler)."""
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.handlers[:] = [handler]
    root.setLevel(level)
