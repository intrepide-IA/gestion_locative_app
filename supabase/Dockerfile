# PostgreSQL d'Onílé (serveur Contabo) : rôles créés au premier démarrage, migrations du dossier voisin.
FROM postgres:17-alpine
COPY hebergement/roles.sh /docker-entrypoint-initdb.d/roles.sh
COPY hebergement/schema.sh /onile/schema.sh
COPY hebergement/sauvegarde.sh /onile/sauvegarde.sh
COPY migrations /onile/migrations
