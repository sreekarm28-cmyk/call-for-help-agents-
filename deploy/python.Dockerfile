FROM python:3.12-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
WORKDIR /app/LiveKit-Vobiz-Outbound

COPY LiveKit-Vobiz-Outbound/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY LiveKit-Vobiz-Outbound/*.py ./
COPY config /app/config
RUN useradd --create-home --uid 10001 agent
USER agent

CMD ["python", "agent.py", "start"]
