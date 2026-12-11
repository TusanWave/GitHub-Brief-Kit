FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY assets/ assets/
COPY locales/ locales/
COPY cli.js commands.js config.js i18n.js index.js report.js ./
USER node
EXPOSE 9000
CMD ["node", "index.js"]
