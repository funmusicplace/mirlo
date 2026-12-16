#!/bin/bash

generate_key() {
  openssl rand -hex 24
}

# these can be created randomly:
echo JWT_SECRET=$(generate_key)
echo REFRESH_TOKEN_SECRET=$(generate_key)
