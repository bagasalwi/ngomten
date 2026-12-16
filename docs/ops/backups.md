# Backups

A systemd user timer (`deploy/ngomten-backup.timer`, 03:17 server time daily, `Persistent=true` so a
missed night runs at the next boot) runs `scripts/backup-daily.sh` (it finds its own checkout;
`BACKUP_DIR` sets the destination, default `/var/lib/ngomten/backups`):

- **Database**: `mysqldump --single-transaction` gzipped to `/var/lib/ngomten/backups/db/
  <db>-<stamp>.sql.gz`, verified with `gzip -t`, kept 14 days (about 0.7 MB each today).
- **Keys**: `.env` (SESSION_SECRET, SOCIAL_SECRETS_KEY, STORAGE_SECRETS_KEY, SMTP …) and the
  storage settings as `keys/keys-<stamp>.tar.gz`, mode 600, kept 14 days. A restored database
  needs them: without SESSION_SECRET two-step verification stops working, without the other two
  the Instagram/TikTok sessions and the bucket key cannot be read.
- **Uploads** (`STORAGE_LOCAL_DIR`): daily snapshot directories under
  `/var/lib/ngomten/backups/uploads/<date>/` made with `rsync --link-dest`, so a file that did
  not change is a hard link to yesterday's copy and costs no space; 7 snapshots kept.

Check: `systemctl --user list-timers ngomten-backup.timer`, `journalctl --user -u
ngomten-backup.service -n 20`, `ls /var/lib/ngomten/backups/db`. Run by hand:
`scripts/backup-daily.sh` (about 2 minutes).

Updates from Pengaturan (scripts/self-update.sh) take their own dump into `backups/` of the repo
before a migration; those are separate from the daily ones. With a bucket in charge only what is
still on the disk is snapshotted (the bucket keeps its own files); without a local upload folder the
snapshot is skipped and the database and keys are still saved.

## Restore

Database (stop the services first so the worker does not write meanwhile):

```
systemctl --user stop ngomten-web ngomten-worker
gunzip -c /var/lib/ngomten/backups/db/ngomten-<stamp>.sql.gz | mysql ngomten
bun run db:migrate    # only when the code is newer than the dump
systemctl --user start ngomten-web ngomten-worker
```

One upload file or directory: copy it back from the snapshot of the day it still existed, e.g.
`cp -a /var/lib/ngomten/backups/uploads/2026-10-22/content/<id> /var/lib/ngomten/uploads/content/`.
A whole-uploads restore is `rsync -a /var/lib/ngomten/backups/uploads/<date>/ /var/lib/ngomten/uploads/`.

Keys on a new server: `tar -xzf keys-<stamp>.tar.gz -C /tmp/keys` and copy the values back into
`.env` (keep it mode 600).

## What this does not cover

Both copies live on the same disk as the app. They protect against deletion, a bad migration or
a failed deploy, not against losing the machine. For that, the `db/` dumps (small) and the newest
uploads snapshot need to be sent off-site (object storage or another machine) by a second step
of the same script; that step needs a destination and its credentials. Include the `keys/` archives,
stored somewhere only you can read.
