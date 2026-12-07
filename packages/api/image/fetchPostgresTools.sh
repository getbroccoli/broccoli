#!/bin/sh
set -eu

# Checksums from the PGDG-signed bookworm-pgdg-archive package indexes.
archive=https://apt-archive.postgresql.org/pub/repos/apt/pool
version=18.7-1.pgdg12+5
arch=$1
dest=$2
case "$arch" in
  amd64)
    client=196d499b4e965fe379bf7a51c7515c39e3553e839258b335d0ee6859e90742bb
    libpq=50186473bcfa5c63d30a817191d4f3d04b961536ab261bcbe4b64adecda25413
    ;;
  arm64)
    client=46ad57c2a86f8c7a66589b82f92c2f14bc6830df989edc62b9e1495a82bed4a9
    libpq=e4f268e63774b858a0a61337dcb1b44d07fa6091d2a7e751b28259e5cd8c2c11
    ;;
  *) printf 'PostgreSQL 18 tools have no pin for %s\n' "$arch" >&2; exit 1 ;;
esac

fetch() {
  package=$1
  file=$dest/${package##*/}
  curl --proto '=https' --proto-redir '=https' -fsSL "$archive/$package" -o "$file"
  printf '%s  %s\n' "$2" "$file" | sha256sum -c
}

mkdir -p "$dest"
fetch "main/p/postgresql-18/postgresql-client-18_${version}_${arch}.deb" "$client"
fetch "18/p/postgresql-18/libpq5_${version}_${arch}.deb" "$libpq"
fetch main/p/postgresql-common/postgresql-client-common_297.pgdg12+1_all.deb \
  607ffb8bf72ad7c762477de6c8f42d228dc9cac06da619e03f8596c4e5a695f5
