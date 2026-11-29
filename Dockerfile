FROM node:22-alpine
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
COPY public ./public
COPY migrations ./migrations

ENV PORT=3000
EXPOSE 3000
# Apply new migrations, then start the app
CMD ["sh", "-c", "node_modules/.bin/tsx src/migrate.ts && exec node_modules/.bin/tsx src/server.ts"]
