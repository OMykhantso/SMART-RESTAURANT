FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json ./
COPY src ./src
ENV DATA_FILE=/app/data/store.json
VOLUME ["/app/data"]
CMD ["npx", "tsx", "src/index.ts"]
