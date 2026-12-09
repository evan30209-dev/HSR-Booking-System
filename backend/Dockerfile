# 高鐵線上訂票模擬系統後端容器映像檔（供 Render Docker 部署，搭配 Azure SQL Database）
FROM python:3.12-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DEBIAN_FRONTEND=noninteractive

# 安裝系統相依套件與 Microsoft ODBC Driver 18 for SQL Server（msodbcsql18）
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        curl \
        gnupg2 \
        ca-certificates \
        unixodbc-dev \
        gcc \
        g++ \
    && curl -fsSL https://packages.microsoft.com/config/debian/12/packages-microsoft-prod.deb -o /tmp/packages-microsoft-prod.deb \
    && dpkg -i /tmp/packages-microsoft-prod.deb \
    && rm -f /tmp/packages-microsoft-prod.deb \
    && apt-get update \
    && ACCEPT_EULA=Y apt-get install -y --no-install-recommends msodbcsql18 \
    && apt-get purge -y --auto-remove gnupg2 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# 先安裝 Python 相依套件以善用 Docker 建置快取
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# 複製後端應用程式碼
COPY db.py app.py ai_app.py llm_app.py check_database.py ./

EXPOSE 5000

# 單 worker 多執行緒：登入簽署金鑰預設存於行程記憶體，避免多 worker 造成 401
CMD ["sh", "-c", "gunicorn --workers 1 --threads 4 --timeout 120 --bind 0.0.0.0:${PORT:-5000} llm_app:app"]
