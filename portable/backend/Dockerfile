FROM node:22-bookworm-slim
WORKDIR /app
COPY backend/package*.json ./
RUN npm ci
COPY backend/tsconfig*.json ./
COPY backend/src ./src
RUN npm run build
COPY portable/backend/seed.cjs /app/seed.cjs
CMD ["node", "dist/main.js"]
