# Ngomten public page

One static page (Indonesian with an English switch; `?lang=en` opens it in English) for the open
source release. Logo files come from `docs/brand/`, fonts from `apps/web/static/fonts/`;
`scripts/site/build-ngomten.sh <out-dir>` puts everything into one folder.

It lives at <https://mokusocial.mokultur.com/ngomten/> until Ngomten has its own domain: Caddy
serves `/var/www/ngomten` there (`handle_path /ngomten/*` in the `mokusocial.mokultur.com` block),
in front of the Mokusocial app. To update it on the server:

```bash
scripts/site/build-ngomten.sh /tmp/ngomten-site
sudo rsync -a --delete /tmp/ngomten-site/ /var/www/ngomten/
```

All links inside the page are relative, so the same folder also works at the root of a domain.
