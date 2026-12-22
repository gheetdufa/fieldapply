# Railway builds only the private sponsored-credit service.
FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production FIELDAPPLY_HOSTED=railway
COPY broker/signup.mjs broker/pages.mjs broker/admin.mjs broker/server.mjs broker/brief.mjs broker/ledger.mjs broker/hosting.mjs ./broker/
COPY lib/device.mjs lib/boards.mjs lib/domain.mjs lib/catalog.mjs ./lib/
COPY public/mark.svg public/field.svg public/stamp.svg ./public/
COPY public/fonts/familjen.woff2 ./public/fonts/
CMD ["node", "broker/server.mjs"]
