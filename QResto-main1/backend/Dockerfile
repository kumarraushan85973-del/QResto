FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY tsconfig.json ./
COPY src ./src
COPY sql ./sql
RUN npm install -D typescript @types/node && npm run build
EXPOSE 5000
CMD ["node", "dist/server.js"]
