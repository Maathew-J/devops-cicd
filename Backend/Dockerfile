FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src

RUN mkdir -p /app/data && chown -R node:node /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=5000
ENV DB_PATH=/app/data/dmsimlabs.db

USER node

EXPOSE 5000

CMD ["npm", "start"]