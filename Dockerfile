FROM node:22-slim

WORKDIR /app

# Copy workspace manifests first for clean Docker layer caching
COPY package.json package-lock.json* ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/server/package.json ./packages/server/
COPY packages/client/package.json ./packages/client/

RUN npm install

# Copy shared & server source (+ root tsconfig.base.json!) and build server
COPY tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY packages/server ./packages/server

RUN npm run build --workspace=@jugaad-wars/server

ENV NODE_ENV=production
ENV PORT=2567
EXPOSE 2567

CMD ["npm", "run", "start", "--workspace=@jugaad-wars/server"]

