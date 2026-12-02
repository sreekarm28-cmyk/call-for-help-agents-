FROM node:24-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app

# tsx and the migration CLI currently live in devDependencies and run on the server.
COPY package.json package-lock.json ./
RUN npm ci --include=dev && npm cache clean --force
COPY tsconfig.json tsconfig.server.json ./
COPY server ./server
COPY database ./database
COPY config ./config

USER node
EXPOSE 3001
CMD ["node", "--import", "tsx", "server/index.ts"]
