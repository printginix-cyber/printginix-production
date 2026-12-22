FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY --chown=node:node server.mjs database.mjs pricing.mjs placement.mjs placement.html gang-core.mjs gang-server.mjs gang.html customer-gang.mjs customer-gang.html customer-gang-staff.html staff.html track.html display.html display-core.mjs import-csv.mjs ./
USER node
ENV HOST=0.0.0.0 PORT=8080
EXPOSE 8080
CMD ["node","server.mjs"]
