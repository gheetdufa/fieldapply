# Railway builds only the private sponsored-credit service.
FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production FIELDAPPLY_HOSTED=railway
COPY broker/signup.mjs broker/admin.mjs broker/server.mjs broker/brief.mjs broker/ledger.mjs broker/hosting.mjs ./broker/
COPY lib/device.mjs lib/boards.mjs lib/domain.mjs lib/catalog.mjs ./lib/
CMD ["node", "broker/server.mjs"]
