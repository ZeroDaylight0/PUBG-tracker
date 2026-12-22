FROM python:3.12-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py *.html *.js *.css favicon.svg ./
COPY data data
COPY demo demo
COPY fonts fonts

RUN useradd --create-home tracker && mkdir /data && chown tracker /data
USER tracker
VOLUME /data
EXPOSE 8000
ENV PYTHONUNBUFFERED=1 \
    PUBG_TRACKER_HOST=0.0.0.0 \
    PUBG_TRACKER_NO_BROWSER=1 \
    PUBG_TRACKER_DATA_DIR=/data \
    PUBG_TRACKER_MAPS_DIR=/data/maps
HEALTHCHECK --interval=1m --timeout=5s --start-period=10s \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://localhost:8000/mode', timeout=4)"]
CMD ["python", "app.py"]
