FROM node:24-alpine
WORKDIR /app
COPY server.js package.json ./
COPY src ./src
COPY public ./public
RUN mkdir /data && chown node:node /data
USER node
ENV DB_PATH=/data/scores.sqlite
EXPOSE 3000
CMD ["node","server.js"]
