#!/bin/sh
# Copie quotidienne de la base dans le volume « sauvegardes » : un fichier par jour du mois, remplacé le mois
# suivant. Chaque copie est d'abord restaurée dans une base d'essai : une copie illisible ne remplace jamais
# une bonne copie.
# shortcut: copies sur le même serveur que la base, à envoyer ailleurs pour survivre à la perte du serveur.
set -eu
umask 077

copier() {
  pg_dump -Fc -d postgres -f /sauvegardes/en-cours || return 1
  if [ "$(psql -d postgres -tAc "select count(*) from pg_database where datname = 'onile_essai_restauration'")" = 0 ]; then
    createdb -T template0 onile_essai_restauration || return 1
  fi
  pg_restore --clean --if-exists --exit-on-error -d onile_essai_restauration /sauvegardes/en-cours || return 1
  contenu=$(psql -d onile_essai_restauration -tAc "select (select count(*) from auth.users) || ' comptes, ' || (select count(*) from public.sauvegardes) || ' sauvegardes'") || return 1
  mv /sauvegardes/en-cours "/sauvegardes/onile-jour-$(date -u +%d).dump" || return 1
  touch /sauvegardes/derniere
  echo "Copie restaurée et vérifiée : $contenu"
}

while :; do
  if copier; then
    sleep 86400
  else
    echo 'Copie impossible, nouvel essai dans une heure.' >&2
    sleep 3600
  fi
done
