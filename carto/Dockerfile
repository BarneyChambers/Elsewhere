# Local, throwaway Carto renderer. No production data or network services.
FROM debian:trixie-slim
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates osm2pgsql osmium-tool postgresql postgresql-contrib postgis \
    postgresql-postgis python3-mapnik fonts-noto-core fonts-noto-extra \
    nodejs npm && rm -rf /var/lib/apt/lists/*
RUN npm install -g --ignore-scripts --no-audit --no-fund carto@1.2.0
WORKDIR /tmp
USER postgres
ENTRYPOINT ["bash","/render/render.sh"]
