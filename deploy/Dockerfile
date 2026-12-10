FROM node:22-alpine
ENV NODE_ENV=production LUZ_HABANA_HOST=0.0.0.0 PORT=4173
WORKDIR /app
COPY --chown=node:node dist/ ./dist/
COPY --chown=node:node server/index.mjs ./server/index.mjs
USER node
EXPOSE 4173
CMD ["node", "server/index.mjs"]
