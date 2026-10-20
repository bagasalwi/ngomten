"""Mokusocial social-service: logs in to and publishes on Instagram and TikTok.

Internal only (127.0.0.1, X-Internal-Token). Stateless for credentials: the caller (the web app or
the worker) sends the decrypted session per request and stores the updated one, encrypted, itself.
The only state kept here is a login in progress (a thread waiting for a code or a browser login).
"""
