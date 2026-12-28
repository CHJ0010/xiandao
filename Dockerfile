# 鲜到 · 零依赖 Node 服务（Node 22 内置 http + node:sqlite）
FROM node:22-alpine

WORKDIR /app

# 无第三方依赖，只需要运行时文件
COPY package.json ./
COPY server ./server
COPY index.html ./
COPY assets ./assets

# 数据目录：SQLite 文件放在 /data，便于挂载持久卷
ENV PORT=8080 \
    DATA_DIR=/data \
    ALLOW_RESET=true

RUN mkdir -p /data
VOLUME ["/data"]
EXPOSE 8080

CMD ["node", "server/index.js"]
