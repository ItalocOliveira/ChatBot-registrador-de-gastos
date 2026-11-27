FROM node:22-bookworm-slim

# openssl: exigido pelo Prisma em imagens slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

RUN npx prisma generate
RUN npm run build

# Remove devDependencies (typescript, ts-node, @types/*) da imagem final
RUN npm prune --omit=dev

ENV NODE_ENV=production

CMD ["sh", "-c", "npx prisma migrate deploy && npm start"]
