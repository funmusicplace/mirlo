#!/bin/bash
NAMESPACE=$1

if [ -z "${NAMESPACE}" ]
then
    echo "Run as: $0 <namespace>"
    exit -1
fi

REDIS_PASSWORD=$(openssl rand -hex 24)

kubectl -n ${NAMESPACE} create secret generic redis \
  --from-literal=password=${REDIS_PASSWORD}

kubectl -n ${NAMESPACE} apply -f redis.yaml
