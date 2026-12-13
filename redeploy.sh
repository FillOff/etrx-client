#!/bin/bash

mv /root/.docker/config.json.disabled /root/.docker/config.json
systemctl restart docker

docker build -t etrx-client .
docker stop etrx-client
docker rm etrx-client
docker run -itd --name etrx-client -p 3000:3000 etrx-client

mv /root/.docker/config.json /root/.docker/config.json.disabled
systemctl restart docker

docker start etrx.db
docker start etrx.api
docker start etrx-client
