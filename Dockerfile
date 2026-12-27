FROM node:24-alpine
WORKDIR /app
COPY package.json ./
COPY server/local.js ./server/local.js
COPY src/game ./src/game
COPY public ./public
RUN mkdir /data && chown node:node /data
USER node
ENV DB_PATH=/data/scores.sqlite
EXPOSE 3000
CMD ["node","server/local.js"]
