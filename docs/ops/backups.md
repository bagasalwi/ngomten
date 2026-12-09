# Backups

A systemd user timer (`ngomten-backup.timer`, 03:17 WIB daily, `Persistent=true` so a missed
night runs at the next boot) runs `scripts/backup-daily.sh`:

- **Database**: `mysqldump --single-transaction` gzipped to `/var/lib/ngomten/backups/db/
  <db>-<stamp>.sql.gz`, verified with `gzip -t`, kept 14 days (about 0.7 MB each today).
- **Uploads** (`STORAGE_LOCAL_DIR`, 4.4 GB today): daily snapshot directories under
  `/var/lib/ngomten/backups/uploads/<date>/` made with `rsync --link-dest`, so a file that did
  not change is a hard link to yesterday's copy and costs no space; 7 snapshots kept.

Check: `systemctl --user list-timers ngomten-backup.timer`, `journalctl --user -u
ngomten-backup.service -n 20`, `ls /var/lib/ngomten/backups/db`. Run by hand:
`scripts/backup-daily.sh` (about 2 minutes).

The migration deploy scripts still take their own dump into `backups/` of the repo before a
migration; those are separate from the daily ones.

## Restore

Database (stop the services first so the worker does not write meanwhile):

```
systemctl --user stop ngomten-web ngomten-worker
gunzip -c /var/lib/ngomten/backups/db/ngomten-<stamp>.sql.gz | mysql ngomten
systemctl --user start ngomten-web ngomten-worker
```

One upload file or directory: copy it back from the snapshot of the day it still existed, e.g.
`cp -a /var/lib/ngomten/backups/uploads/2026-10-22/content/<id> /var/lib/ngomten/uploads/content/`.
A whole-uploads restore is `rsync -a /var/lib/ngomten/backups/uploads/<date>/ /var/lib/ngomten/uploads/`.

## What this does not cover

Both copies live on the same disk as the app. They protect against deletion, a bad migration or
a failed deploy, not against losing the machine. For that, the `db/` dumps (small) and the newest
uploads snapshot need to be sent off-site (object storage or another machine) by a second step
of the same script; that step needs a destination and its credentials.
