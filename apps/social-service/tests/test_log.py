import json
import logging

from social_service.log import JsonFormatter, redact


def test_sensitive_keys_are_redacted_at_any_depth():
    data = {"password": "pw", "settings": {"x": 1}, "nested": {"sessionid": "abc", "proxy": "http://u:p@h:1", "ok": 1}, "list": [{"cookies": [1]}]}
    clean = redact(data)
    text = json.dumps(clean)
    assert "pw" not in text and "abc" not in text and "u:p@" not in text
    assert clean["nested"]["ok"] == 1


def test_formatter_never_writes_secrets():
    record = logging.LogRecord("social", logging.INFO, __file__, 1, "ig.publish.start", None, None)
    record.fields = {"kind": "photo", "password": "rahasia", "settings": {"sessionid": "s"}}
    line = JsonFormatter().format(record)
    assert "rahasia" not in line and '"sessionid"' not in line and '"kind": "photo"' in line
