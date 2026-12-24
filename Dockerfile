# Site + API Onílé (Coolify, serveur Contabo). Aucune dépendance npm.
FROM node:24-alpine
WORKDIR /app
COPY server ./server
COPY landing ./landing
ENV NODE_ENV=production PORT=10000 SITE_DIR=/app/landing
USER node
EXPOSE 10000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- http://127.0.0.1:10000/api/sante || exit 1
CMD ["node", "server/index.mjs"]
