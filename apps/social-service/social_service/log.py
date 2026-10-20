"""JSON logs without secrets: values of sensitive keys are replaced, long strings are cut."""
import json
import logging
import sys
import time

SENSITIVE = {"password", "settings", "session", "sessionid", "cookies", "cookie", "proxy", "token",
             "authorization", "secret", "code", "verification_code", "tt-target-idc", "account"}


def redact(value, depth=0):
    if depth > 4:
        return "…"
    if isinstance(value, dict):
        return {k: ("[redacted]" if str(k).lower() in SENSITIVE else redact(v, depth + 1)) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [redact(v, depth + 1) for v in value[:20]]
    if isinstance(value, str) and len(value) > 300:
        return value[:300] + "…"
    return value


class JsonFormatter(logging.Formatter):
    def format(self, record):
        payload = {"ts": round(time.time(), 3), "level": record.levelname.lower(), "event": record.getMessage()}
        fields = getattr(record, "fields", None)
        if isinstance(fields, dict):
            payload.update(redact(fields))
        return json.dumps(payload, ensure_ascii=False, default=str)


def get_logger(name="social"):
    logger = logging.getLogger(name)
    if not logger.handlers:
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(JsonFormatter())
        logger.addHandler(handler)
        logger.setLevel(logging.INFO)
        logger.propagate = False
    # The libraries log request details (URLs with ids, sometimes bodies): keep them quiet.
    for noisy in ("instagrapi", "public_request", "private_request", "autotok", "urllib3", "httpx"):
        logging.getLogger(noisy).setLevel(logging.ERROR)
    return logger


def log(event, **fields):
    get_logger().info(event, extra={"fields": fields})
