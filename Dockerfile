FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node server.mjs order-code.mjs staff.html track.html package.json import-csv.mjs ./
RUN mkdir -p /app/data && chown node:node /app/data
USER node
ENV HOST=0.0.0.0 PORT=8080 PG_DB_PATH=/app/data/production.sqlite
EXPOSE 8080
CMD ["node","server.mjs"]
