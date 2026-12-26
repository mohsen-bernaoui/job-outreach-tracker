FROM node:24-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY prisma ./prisma
COPY prisma.config.js ./
RUN npx prisma generate
COPY src ./src
USER node
EXPOSE 4000
# Pending migrations are applied before the API starts.
CMD ["sh", "-c", "npx prisma migrate deploy && node src/server.js"]
