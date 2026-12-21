#!/bin/zsh -f
# Exécution locale uniquement. Aucun secret dans le dépôt ni dans les arguments.
emulate -L zsh
set -eu
umask 077
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "${0:A:h}/.."
if ! command -v node >/dev/null || [[ ! -d node_modules/@netlify/blobs ]]; then
 print -u2 'Node.js et les dépendances du projet sont requis. Installer les dépendances avec npm ci dans le dépôt.'
 exit 1
fi
export NETLIFY_SITE_ID=19d3e1ef-4882-44ff-a458-0bcba6fbc791
dest="$HOME/CDB-Backups"
keydir="$HOME/.cdb-keys"
keyfile="$keydir/finance-v1.key"
print 'CDB Projects · Sauvegarde locale de cdbprojects.com'
print 'Le jeton Netlify ne sera pas enregistré. Aucun déploiement.'
if [[ ! -t 0 ]]; then
 print -u2 'Lance ce fichier dans Terminal.'
 exit 1
fi
read -rs 'secret?Jeton Netlify temporaire (saisie masquée) > '
print
[[ -n "$secret" ]] || exit 1
for folder in "$keydir" "$dest"; do
 [[ ! -L "$folder" ]] || exit 1
 mkdir -p "$folder"
 [[ -O "$folder" ]] || exit 1
 chmod 700 "$folder"
done
if [[ ! -e "$keyfile" ]]; then
 if [[ -n "$(find "$dest" -name '*.cdb' -print -quit)" ]]; then
  print -u2 'Clé manquante. Restaurer la clé précédente avant de continuer.'
  exit 1
 fi
 node -e 'require("node:fs").writeFileSync(process.argv[1],require("node:crypto").randomBytes(32).toString("hex"),{mode:0o600,flag:"wx"})' "$keyfile"
fi
[[ -f "$keyfile" && -O "$keyfile" && ! -L "$keyfile" ]] || exit 1
chmod 600 "$keyfile"
print "Clé locale à conserver séparément dans un coffre sécurisé : $keyfile"
export CDB_BACKUP_KEY="$(<"$keyfile")"
archive="$dest/CRM-$(date -u +%Y%m%dT%H%M%SZ).cdb"
NETLIFY_AUTH_TOKEN="$secret" node scripts/crm-backup.mjs capture "$archive"
unset secret
node scripts/crm-backup.mjs verify "$archive"
unset CDB_BACKUP_KEY
print "Copie vérifiée : $archive"
print 'Conserver une copie indépendante de la clé et révoquer le jeton temporaire.'
